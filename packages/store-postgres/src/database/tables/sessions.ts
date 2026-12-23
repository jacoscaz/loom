
import type { Generated, Insertable, Selectable, UpdateResult } from "kysely";
import { ensureTrx, sql, type DB } from "../client.js";
import { randomUUIDv7 } from "node:crypto";
import type { ActivationUsage, ActiveSession, SessionMetrics, SessionType } from "@loom/lib-proto";

export interface DBSession {
  /** Session id. */
  id: string;
  /** Channel the session is associated with, e.g. `telegram:<chat_id>`. */
  channel_id: string;
  /** Whether this session is the active session for its channel. */
  channel_active: boolean;
  type: Generated<SessionType>;
  /** Date when the session was created. */
  created_at: Date;
  /** Date of the latest completed activation. */
  activated_at: Generated<Date | null>;
  /** Prompt size of the latest activation, in tokens. */
  prompt_size: Generated<number>;
  /** Total input tokens, including cached ones. */
  input_tokens_count: Generated<number>;
  /** Total input tokens read from the provider's cache. */
  cached_tokens_count: Generated<number>;
  /** Total output tokens. */
  output_tokens_count: Generated<number>;
  /** Tool server that handled this session. */
  tool_server: string;
  /** Who or what is on the other side of the channel, if known. */
  description: string | null;
}

export type InsertableSession = Insertable<DBSession>;
export type SelectableSession = Selectable<DBSession>;

/** Creates the session, of the given type, if it does not exist yet. */
export const upsertSession = async (db: DB, tool_server: string, channel_id: string, type: SessionType, session_id?: string, description?: string): Promise<{ id: string; description: string | null }> => {
  return await ensureTrx(db, async (trx) => {
    if (session_id) {
      const existing = await trx.selectFrom('sessions')
        .where('id', '=', session_id)
        .select(['channel_id', 'tool_server', 'type'])
        .executeTakeFirst();
      if (existing) {
        if (existing.channel_id !== channel_id || existing.tool_server !== tool_server || existing.type !== type) {
          throw new Error(`Session ${session_id} already exists with different channel: ${existing.channel_id ?? 'null'} vs ${channel_id ?? 'null'}`);
        }
      }
    }
    const existing = await trx.selectFrom('sessions')
      .where('channel_id', '=', channel_id)
      .where('tool_server', '=', tool_server)
      .where('type', '=', type)
      .where('channel_active', '=', true)
      .select(['channel_id', 'tool_server', 'type', 'id', 'description'])
      .executeTakeFirst();
    if (existing) {
      if (description !== undefined) {
        await trx.updateTable('sessions')
          .where('id', '=', existing.id)
          .set({ description })
          .execute();
      }
      return { id: existing.id, description: description ?? existing.description };
    }
    // The new session takes over the channel: at most one can be active.
    await trx.updateTable('sessions')
      .where('channel_id', '=', channel_id)
      .where('channel_active', '=', true)
      .set({ channel_active: false })
      .execute();
    session_id = randomUUIDv7();
    await trx.insertInto('sessions')
      .values({
        id: session_id,
        type,
        channel_id,
        tool_server,
        created_at: new Date(),
        channel_active: true,
        description: description ?? null,
      })
      .execute();
    return { id: session_id, description: description ?? null };
  });
};

/**
 * The active sessions that have at least one unprocessed message, optionally
 * limited to those of the given type.
 */
export const selectSessionsWithUnprocessedMessages = async (db: DB, type?: SessionType): Promise<{ session_id: string; channel_id: string; tool_server: string; session_type: SessionType }[]> => {
  const rows = await db.selectFrom('sessions as s')
    .where('s.channel_active', '=', true)
    .$if(type !== undefined, qb => qb.where('s.type', '=', type!))
    .where('s.id', 'in',
      qb => qb.selectFrom('messages as m')
        .where('m.processed_at', 'is', null)
        .select('m.session_id')
        .distinct()
    )
    .select([
      's.id as session_id',
      's.channel_id',
      's.tool_server',
      's.type as session_type',
    ])
    .execute();
  return rows;
};

export const selectSessionMetrics = async (db: DB, session_id: string): Promise<SessionMetrics | undefined> => {
  return await db.selectFrom('sessions')
    .where('id', '=', session_id)
    .select(['activated_at', 'prompt_size', 'input_tokens_count', 'cached_tokens_count', 'output_tokens_count'])
    .executeTakeFirst();
};

/** Records an activation that just completed, using the given tokens. */
export const updateSessionMetrics = async (db: DB, session_id: string, usage: ActivationUsage): Promise<void> => {
  await db.updateTable('sessions')
    .where('id', '=', session_id)
    .set(eb => ({
      activated_at: sql<Date>`now()`,
      prompt_size: usage.input_size,
      input_tokens_count: eb('input_tokens_count', '+', usage.input_size),
      cached_tokens_count: eb('cached_tokens_count', '+', usage.cached_size),
      output_tokens_count: eb('output_tokens_count', '+', usage.output_size),
    }))
    .execute();
};

/** Id of the channel the session is bound to, if any. */
export const selectSessionChannel = async (db: DB, session_id: string): Promise<string | undefined> => {
  const row = await db.selectFrom('sessions')
    .where('id', '=', session_id)
    .select('channel_id')
    .executeTakeFirst();
  return row?.channel_id ?? undefined;
};

export const selectSessionType = async (db: DB, session_id: string): Promise<SessionType | undefined> => {
  const row = await db.selectFrom('sessions')
    .where('id', '=', session_id)
    .select('type')
    .executeTakeFirst();
  return row?.type;
};

export const selectActiveSessionForChannel = async (db: DB, channel_id: string): Promise<{ session_id: string; channel_id: string; tool_server: string; session_type: SessionType } | undefined> => {
  return await db.selectFrom('sessions')
    .where('channel_id', '=', channel_id)
    .where('channel_active', '=', true)
    .select(['id as session_id', 'channel_id', 'tool_server', 'type as session_type'])
    .executeTakeFirst();
};

/** The active session of each channel, most recently activated first. */
export const selectActiveSessions = async (db: DB, type?: SessionType): Promise<ActiveSession[]> => {
  return await db.selectFrom('sessions')
    .where('channel_active', '=', true)
    .$if(type !== undefined, qb => qb.where('type', '=', type!))
    .select(['id as session_id', 'channel_id', 'tool_server', 'type as session_type', 'description', 'activated_at'])
    .orderBy('activated_at', ob => ob.desc().nullsLast())
    .execute();
};

export const updateActiveSessionForChannel = async (db: DB, channel_id: string, session_id: string): Promise<void> => {
  await ensureTrx(db, async (trx) => {
    await trx.updateTable('sessions')
      .where('channel_id', '=', channel_id)
      .set({ channel_active: false })
      .execute();
    const { numUpdatedRows } = await trx.updateTable('sessions')
      .where('channel_id', '=', channel_id)
      .where('id', '=', session_id)
      .set({ channel_active: true })
      .executeTakeFirstOrThrow();
    if (numUpdatedRows === 0n) {
      throw new Error(`no session found with id ${session_id} for channel ${channel_id}`);
    }
  });
};
