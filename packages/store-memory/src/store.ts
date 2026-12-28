
import { type ActivationHandler, type ActiveSession, type Block, type CompactionHandler, getCompactionLength, type Message, type SessionMetrics, type SessionType, type Store, type ToolRespBlock } from "@loom/lib-proto";
import { randomUUIDv7 } from "node:crypto";

interface Entry {
  message: Message;
  /**
   * Insertion order, playing the role of Postgres' message `id`.
   */
  order: number;
  /**
   * When the entry was fed to the model (i.e. flagged processed), playing
   * the role of Postgres' `processed_at`. Undefined marks messages the
   * agent has yet to process: incoming events and tool responses.
   */
  processed_at?: number;
}

/**
 * Plays the role of a row of Postgres' `sessions` table.
 */
interface Session {
  id: string;
  channel_id: string;
  /** Whether this is the active session for its channel: at most one is. */
  channel_active: boolean;
  tool_server: string;
  type: SessionType;
  description: string | null;
  metrics: SessionMetrics;
  entries: Entry[];
}

const isEntryProcessed = (entry: Entry): boolean => entry.processed_at !== undefined;

/**
 * Same ordering as store-postgres' selectHistory(): processed messages by
 * processing time, then the unprocessed ones by arrival. Entries processed
 * in the same activation share one processed_at, so their relative
 * insertion order (the role of Postgres' `id`) decides. This keeps
 * envelopes that arrive while the model is busy after the model's response
 * instead of before it, which would both misrepresent the conversation and
 * split tool calls from their responses.
 *
 * For the latter reason, tool responses come first among the messages that
 * share a processed_at: other messages may have arrived while the tools were
 * running. The calls they answer always belong to the previous activation.
 */
const orderForHistory = (a: Entry, b: Entry): number => {
  const pa = a.processed_at ?? Number.MAX_SAFE_INTEGER;
  const pb = b.processed_at ?? Number.MAX_SAFE_INTEGER;
  const ra = a.message.role === 'tool_resp' ? 0 : 1;
  const rb = b.message.role === 'tool_resp' ? 0 : 1;
  return (pa - pb) || (ra - rb) || (a.order - b.order);
};

/**
 * Minimal in-memory implementation of the Store interface. Sessions are
 * lost on process exit; everything is keyed by session id.
 */
export class MemoryStore implements Store {

  // Maps session ids to sessions
  #sessions: Map<string, Session> = new Map();

  /** Counts every inserted message; plays the role of Postgres' `id`. */
  #arrival: number = 0;

  async open(): Promise<void> {
  }

  async close(): Promise<void> {
    this.#sessions.clear();
  }

  async upsertSession(tool_server: string, channel_id: string, type: SessionType, session_id?: string, description?: string): Promise<{ id: string; description: string | null }> {
    // As in store-postgres, a provided session_id is only checked for
    // conflicts: new sessions always get an ID of their own.
    const known = session_id ? this.#sessions.get(session_id) : undefined;
    if (known && (known.channel_id !== channel_id || known.tool_server !== tool_server || known.type !== type)) {
      throw new Error(`Session ${session_id} already exists with different channel: ${known.channel_id} vs ${channel_id}`);
    }
    const active = this.#findActiveSession(channel_id);
    if (active && active.tool_server === tool_server && active.type === type) {
      active.description = description ?? active.description;
      return { id: active.id, description: active.description };
    }
    // The new session takes over the channel.
    if (active) {
      active.channel_active = false;
    }
    const id = randomUUIDv7();
    this.#sessions.set(id, {
      id,
      channel_id,
      channel_active: true,
      tool_server,
      type,
      description: description ?? null,
      metrics: {
        activated_at: null,
        prompt_size: 0,
        input_tokens_count: 0,
        cached_tokens_count: 0,
        output_tokens_count: 0,
      },
      entries: [],
    });
    return { id, description: description ?? null };
  }

  #findActiveSession(channel_id: string): Session | undefined {
    return Array.from(this.#sessions.values())
      .find(session => session.channel_active && session.channel_id === channel_id);
  }

  async insertMessage(session_id: string, message: Message): Promise<void> {
    // Mirrors the foreign key between messages and sessions in Postgres.
    const session = this.#sessions.get(session_id);
    if (!session) {
      throw new Error(`no session found with id ${session_id}`);
    }
    session.entries.push({ message, order: this.#arrival += 1 });
  }

  async getSessionsWithUnprocessedMessages(type?: SessionType): Promise<{ session_id: string; channel_id: string; tool_server: string; session_type: SessionType }[]> {
    return Array.from(this.#sessions.values())
      .filter(session => session.channel_active && (type === undefined || session.type === type))
      .filter(session => session.entries.some(entry => !isEntryProcessed(entry)))
      .map(({ id, channel_id, tool_server, type }) => ({ session_id: id, channel_id, tool_server, session_type: type }));
  }

  async getSessionMessages(session_id: string): Promise<Message[]> {
    const entries = this.#sessions.get(session_id)?.entries;
    if (!entries) {
      return [];
    }
    return [...entries].sort(orderForHistory).map(entry => entry.message);
  }

  async getMessagesForActivation(session_id: string, handler: ActivationHandler): Promise<boolean> {
    const session = this.#sessions.get(session_id);
    if (!session) {
      return false;
    }
    const { entries } = session;
    // Only the messages present now, and not those inserted while the
    // handler is running, are flagged as processed below.
    const unprocessed = entries.filter(entry => !isEntryProcessed(entry));
    if (unprocessed.length === 0) {
      return false;
    }
    // Snapshot the history before running the handler: entries appended
    // while it runs (e.g. envelopes arriving mid-generation) must be
    // ordered AFTER the handler's output, not before it.
    const history = await this.getSessionMessages(session_id);
    // If the handler throws, nothing below runs and the unprocessed
    // messages remain so, mirroring the PostgreSQL implementation.
    const { output, usage } = await handler(history);
    // now() is constant within a transaction in Postgres: the fetched
    // messages and the processed outputs share one processed_at and are
    // ordered by id. The outputs are appended after the flagging loop, so
    // their orders are strictly greater: same semantics.
    const now = this.#arrival += 1;
    for (const entry of unprocessed) {
      entry.processed_at = now;
    }
    for (const { message, processed } of output) {
      entries.push({ message, order: this.#arrival += 1, ...(processed ? { processed_at: now } : {}) });
    }
    const { metrics } = session;
    session.metrics = {
      activated_at: new Date(),
      prompt_size: usage.input_size,
      input_tokens_count: metrics.input_tokens_count + usage.input_size,
      cached_tokens_count: metrics.cached_tokens_count + usage.cached_size,
      output_tokens_count: metrics.output_tokens_count + usage.output_size,
    };
    return true;
  }

  async setToolResponse(session_id: string, response: ToolRespBlock): Promise<void> {
    const matches = (block: Block) => block.type === 'tool_resp' && block.call_id === response.call_id;
    const entry = (this.#sessions.get(session_id)?.entries ?? []).find(({ message, processed_at }) => {
      return processed_at === undefined && message.role === 'tool_resp' && message.blocks.some(matches);
    });
    if (!entry) {
      throw new Error(`no pending response to tool call ${response.call_id} in session ${session_id}`);
    }
    // Replaced rather than edited: histories returned earlier share the message.
    entry.message = {
      ...entry.message,
      blocks: entry.message.blocks.map(block => matches(block) ? response : block),
    } as Message;
  }

  async getMessagesForCompaction(session_id: string, keep_recent: number, handler: CompactionHandler): Promise<boolean> {
    const entries = this.#sessions.get(session_id)?.entries;
    if (!entries) {
      return false;
    }
    const history = [...entries].sort(orderForHistory);
    const processed = history.filter(isEntryProcessed).length;
    const length = getCompactionLength(history.map(entry => entry.message), processed, keep_recent);
    if (length === 0) {
      return false;
    }
    const to_compact = history.slice(0, length);
    const message = await handler(to_compact.map(entry => entry.message));
    // Taking over the position of the first compacted entry sorts the summary
    // before the entries that were kept. Edited in place, as entries
    // may have been appended while the handler was running.
    const { order, processed_at } = to_compact[0]!;
    const compacted = new Set(to_compact);
    const kept = entries.filter(entry => !compacted.has(entry));
    entries.splice(0, entries.length, { message, order, processed_at }, ...kept);
    return true;
  }

  async getSessionMetrics(session_id: string): Promise<SessionMetrics | undefined> {
    const session = this.#sessions.get(session_id);
    return session && { ...session.metrics };
  }

  async getSessionChannel(session_id: string): Promise<string | undefined> {
    return this.#sessions.get(session_id)?.channel_id;
  }

  async getSessionType(session_id: string): Promise<SessionType | undefined> {
    return this.#sessions.get(session_id)?.type;
  }

  async getActiveSessionForChannel(channel_id: string): Promise<{ session_id: string; channel_id: string; tool_server: string; session_type: SessionType } | undefined> {
    const session = this.#findActiveSession(channel_id);
    return session && { session_id: session.id, channel_id, tool_server: session.tool_server, session_type: session.type };
  }

  async getActiveSessions(type?: SessionType): Promise<ActiveSession[]> {
    return Array.from(this.#sessions.values())
      .filter(session => session.channel_active && (type === undefined || session.type === type))
      .map(({ id, channel_id, tool_server, type, description, metrics }) => ({
        session_id: id, channel_id, tool_server, session_type: type, description, activated_at: metrics.activated_at,
      }))
      .sort((a, b) => (b.activated_at?.getTime() ?? 0) - (a.activated_at?.getTime() ?? 0));
  }

  async setActiveSessionForChannel(channel_id: string, session_id: string): Promise<void> {
    const session = this.#sessions.get(session_id);
    if (session?.channel_id !== channel_id) {
      throw new Error(`no session found with id ${session_id} for channel ${channel_id}`);
    }
    const active = this.#findActiveSession(channel_id);
    if (active) {
      active.channel_active = false;
    }
    session.channel_active = true;
  }

};
