
import type { Generated, Insertable, Selectable, UpdateResult } from "kysely";
import { ensureTrx, sql, type DB } from "../client.js";
import { randomUUIDv7 } from "node:crypto";
import type { ActivationUsage, SessionMetrics, SessionType } from "@loom/lib-proto";

export interface DBSession {
  /** Session id. */
  id: string;
  /** Channel the session is associated with, e.g. `telegram:<chat_id>`. */
  channel_id: string | null;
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
}

export type InsertableSession = Insertable<DBSession>;
export type SelectableSession = Selectable<DBSession>;

/** Creates the session, of the given type, if it does not exist yet. */
export const ensureSession = async (db: DB, session_id: string, channel_id?: string | null, type: SessionType = 'interactive'): Promise<string> => {
  return await ensureTrx(db, async (trx) => {
    const existing = await trx.selectFrom('sessions')
      .where('id', '=', session_id)
      .select('channel_id')
      .executeTakeFirst();

    if (existing) {
      if (existing.channel_id && existing.channel_id !== channel_id) {
        throw new Error(`Session ${session_id} already exists with different channel: ${existing.channel_id ?? 'null'} vs ${channel_id ?? 'null'}`);
      }
    } else {
      await trx.insertInto('sessions')
        .values({ id: session_id, type, channel_id, created_at: new Date(), channel_active: !!channel_id })
        .execute();
    }
    return session_id;
  });
};

/**
 * Ids of the sessions that have at least one unprocessed message, optionally
 * limited to those of the given type.
 */
export const selectSessionsWithUnprocessedMessages = async (db: DB, type?: SessionType): Promise<string[]> => {
  const rows = await db.selectFrom('messages')
    .innerJoin('sessions', 'sessions.id', 'messages.session_id')
    .where('messages.processed_at', 'is', null)
    .$if(type !== undefined, qb => qb.where('sessions.type', '=', type!))
    .select('messages.session_id')
    .distinct()
    .execute();
  return rows.map(r => r.session_id);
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

export const selectActiveSessionForChannel = async (db: DB, channel_id: string): Promise<string | undefined> => {
  return await db.selectFrom('sessions')
    .where('channel_id', '=', channel_id)
    .where('channel_active', '=', true)
    .select('id')
    .executeTakeFirst()
    .then(rows => rows?.id);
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
