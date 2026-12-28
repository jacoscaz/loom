
import type { Generated, Insertable, Selectable } from "kysely";
import { sql } from "kysely";
import { type ActivationHandler, type Block, getCompactionLength, type Message, type ToolRespBlock } from "@loom/lib-proto";
import { type DB, ensureTrx } from "../client.js";
import { updateSessionMetrics } from "./sessions.js";

export interface DBMessage {
  id: Generated<number>;
  session_id: string;
  created_at: Date;
  /**
   * When the message was fed to the model. NULL marks messages the agent
   * has yet to process: incoming events and tool responses.
   */
  processed_at: Date | null;
  role: Message['role'];
  blocks: Block[];
}

export type InsertableDBMessage = Insertable<DBMessage>;
export type SelectableDBMessage = Selectable<DBMessage>;

export const toMessage = (row: Pick<SelectableDBMessage, 'session_id' | 'role' | 'blocks'>): Message => ({
  session_id: row.session_id,
  role: row.role,
  blocks: row.blocks,
} as Message);

/**
 * Persists an incoming (unprocessed) user message, creating the session if
 * needed. Once this resolves the message is durable.
 */
export const insertMessage = async (db: DB, session_id: string, message: Message): Promise<void> => {
  await db.insertInto('messages')
    .values({ session_id, created_at: new Date(), processed_at: null, role: message.role, blocks: message.blocks })
    .execute();
};

/**
 * A session's history in the order the model saw it: processed messages by
 * processing time, then the unprocessed ones. Ordering by processing time
 * rather than by arrival keeps envelopes that arrive while the model is
 * busy after the model's response instead of before it, which would both
 * misrepresent the conversation and split tool calls from their responses.
 * Within one activation (same processed_at) insertion order wins, except that
 * tool responses come first: other messages may have arrived while the tools
 * were running, and would otherwise separate the responses from their calls,
 * which always belong to the previous activation.
 */
export const selectHistory = async (db: DB, session_id: string): Promise<SelectableDBMessage[]> => {
  return await db.selectFrom('messages')
    .where('session_id', '=', session_id)
    .orderBy(sql`processed_at asc nulls last`)
    .orderBy(sql`role = 'tool_resp' desc`)
    .orderBy('id', 'asc')
    .selectAll()
    .execute();
};

/**
 * Calls the provided `handler` function with the entire conversation
 * history of the session if the latter contains unprocessed messages.
 * Persists the messages returned by `handler` and updates the metrics of the
 * session.
 *
 * Meant to be called in a `while()` loop: returns true if execution might
 * have created additional unprocessed messages, false otherwise. If the
 * handler throws nothing is persisted and the unprocessed messages remain
 * so, to be picked up by a later activation.
 */
export const selectMessagesForActivation = async (
  db: DB,
  session_id: string,
  handler: ActivationHandler,
): Promise<boolean> => {
  const history = await selectHistory(db, session_id);
  // Only the messages fetched here, and not those inserted while the
  // handler is running (e.g. envelopes arriving mid-generation), are
  // flagged as processed below.
  const unprocessed_ids = history.filter(m => m.processed_at === null).map(m => m.id);
  if (unprocessed_ids.length === 0) {
    return false;
  }
  const { output, usage } = await handler(history.map(toMessage));
  await ensureTrx(db, async (trx) => {
    // now() is constant within a transaction: the fetched messages and the
    // processed outputs share one processed_at and are ordered by id.
    await trx.updateTable('messages')
      .set({ processed_at: sql`now()` })
      .where('id', 'in', unprocessed_ids)
      .execute();
    if (output.length > 0) {
      await trx.insertInto('messages')
        .values(output.map(({ message, processed }) => ({
          session_id,
          created_at: sql<Date>`now()`,
          processed_at: processed ? sql<Date>`now()` : null,
          role: message.role,
          blocks: message.blocks,
        })))
        .execute();
    }
    await updateSessionMetrics(trx, session_id, usage);
  });
  return true;
};

/** Replaces the response to a tool call within the unprocessed messages. */
export const updateToolResponse = async (db: DB, session_id: string, response: ToolRespBlock): Promise<void> => {
  const matches = (block: Block) => block.type === 'tool_resp' && block.call_id === response.call_id;
  await ensureTrx(db, async (trx) => {
    const rows = await trx.selectFrom('messages')
      .where('session_id', '=', session_id)
      .where('role', '=', 'tool_resp')
      .where('processed_at', 'is', null)
      .select(['id', 'blocks'])
      .forUpdate()
      .execute();
    const row = rows.find(({ blocks }) => blocks.some(matches));
    if (!row) {
      throw new Error(`no pending response to tool call ${response.call_id} in session ${session_id}`);
    }
    await trx.updateTable('messages')
      .set({ blocks: row.blocks.map(block => matches(block) ? response : block) })
      .where('id', '=', row.id)
      .execute();
  });
};

/**
 * Calls the provided `handler` function with the oldest processed messages of
 * the session, then replaces them with the message it returns. At least
 * `keep_recent` processed messages are left alone, as are unprocessed ones.
 *
 * Returns false if there is nothing to compact. If the handler throws nothing
 * is changed.
 */
export const selectMessagesForCompaction = async (
  db: DB,
  session_id: string,
  keep_recent: number,
  handler: (history: Message[]) => Promise<Message>,
): Promise<boolean> => {
  return await ensureTrx(db, async (trx) => {
    // History order, not id order: the two differ for messages that arrived
    // while the model was busy.
    const history = await selectHistory(trx, session_id);
    const processed = history.filter(m => m.processed_at !== null).length;
    const length = getCompactionLength(history.map(toMessage), processed, keep_recent);
    if (length === 0) {
      return false;
    }
    const to_compact = history.slice(0, length);
    const summary = await handler(to_compact.map(toMessage));
    await trx.deleteFrom('messages')
      .where('id', 'in', to_compact.map(m => m.id))
      .execute();
    // Taking over the position of the first compacted message sorts the
    // summary before the messages that were kept.
    const { id, processed_at } = to_compact[0]!;
    await trx.insertInto('messages')
      .values({
        id,
        session_id,
        created_at: sql<Date>`now()`,
        processed_at,
        role: summary.role,
        blocks: summary.blocks,
      })
      .execute();
    return true;
  });
};
