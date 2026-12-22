
import { type ActivationHandler, type Block, type CompactionHandler, getCompactionLength, type Message, type SessionMetrics, type SessionType, type Store, type ToolRespBlock } from "@loom/lib-proto";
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

  // Maps session ids to message entries
  #sessions: Map<string, Entry[]> = new Map();

  // Maps channel ids to session ids
  #channels_sessions: Map<string, string> = new Map();

  // Maps session ids to channel ids
  #sessions_channels: Map<string, string> = new Map();

  // Maps session ids to types; sessions missing from it are interactive
  #sessions_types: Map<string, SessionType> = new Map();

  // Maps session ids to metrics; sessions missing from it were never activated
  #sessions_metrics: Map<string, SessionMetrics> = new Map();

  /** Counts every inserted message; plays the role of Postgres' `id`. */
  #arrival: number = 0;

  async open(): Promise<void> {
  }

  async close(): Promise<void> {
    this.#sessions.clear();
    this.#channels_sessions.clear();
    this.#sessions_channels.clear();
    this.#sessions_types.clear();
    this.#sessions_metrics.clear();
  }

  async ensureSession(session_id: string, channel_id: string | null | undefined, type: SessionType = 'interactive'): Promise<string> {

    // A session bound to a channel must not be re-bound to a different
    // one: mirroring store-postgres, which raises on such a conflict.
    const bound = this.#sessions_channels.get(session_id);
    if (bound && bound !== channel_id) {
      throw new Error(`Session ${session_id} already exists with different channel: ${bound} vs ${channel_id ?? 'null'}`);
    }

    // Unknown sessions are inserted; a provided channel binds and
    // activates on insertion, mirroring store-postgres.
    const known = this.#sessions.has(session_id) || bound !== undefined;
    if (channel_id && !known) {
      this.#sessions_channels.set(session_id, channel_id);
      this.#channels_sessions.set(channel_id, session_id);
    }

    if (!known) {
      this.#sessions_types.set(session_id, type);
    }

    // An empty session may exist before its first message arrives.
    if (!this.#sessions.has(session_id)) {
      this.#sessions.set(session_id, []);
    }

    return session_id;
  }

  async insertMessage(session_id: string, message: Message): Promise<void> {
    const entries = this.#sessions.get(session_id) ?? [];
    entries.push({ message, order: this.#arrival += 1 });
    this.#sessions.set(session_id, entries);
  }

  async getIDsOfSessionsWithUnprocessedMessages(type?: SessionType): Promise<string[]> {
    return Array.from(this.#sessions.entries())
      .filter(([, entries]) => entries.some(entry => !isEntryProcessed(entry)))
      .map(([id]) => id)
      .filter(id => !type || (this.#sessions_types.get(id) ?? 'interactive') === type);
  }

  async getSessionMessages(session_id: string): Promise<Message[]> {
    const entries = this.#sessions.get(session_id);
    if (!entries) {
      return [];
    }
    return [...entries].sort(orderForHistory).map(entry => entry.message);
  }

  async getMessagesForActivation(session_id: string, handler: ActivationHandler): Promise<boolean> {
    const entries = this.#sessions.get(session_id);
    if (!entries) {
      return false;
    }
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
    const metrics = this.#sessions_metrics.get(session_id);
    this.#sessions_metrics.set(session_id, {
      activated_at: new Date(),
      prompt_size: usage.input_size,
      input_tokens_count: (metrics?.input_tokens_count ?? 0) + usage.input_size,
      cached_tokens_count: (metrics?.cached_tokens_count ?? 0) + usage.cached_size,
      output_tokens_count: (metrics?.output_tokens_count ?? 0) + usage.output_size,
    });
    return true;
  }

  async setToolResponse(session_id: string, response: ToolRespBlock): Promise<void> {
    const matches = (block: Block) => block.type === 'tool_resp' && block.call_id === response.call_id;
    const entry = (this.#sessions.get(session_id) ?? []).find(({ message, processed_at }) => {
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
    const entries = this.#sessions.get(session_id);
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
    if (!this.#sessions.has(session_id)) {
      return undefined;
    }
    return {
      activated_at: null,
      prompt_size: 0,
      input_tokens_count: 0,
      cached_tokens_count: 0,
      output_tokens_count: 0,
      ...this.#sessions_metrics.get(session_id),
    };
  }

  async getSessionChannel(session_id: string): Promise<string | undefined> {
    return this.#sessions_channels.get(session_id);
  }

  async getSessionType(session_id: string): Promise<SessionType | undefined> {
    if (!this.#sessions.has(session_id)) {
      return undefined;
    }
    return this.#sessions_types.get(session_id) ?? 'interactive';
  }

  async getActiveSessionForChannel(channel_id: string): Promise<string | undefined> {
    return this.#channels_sessions.get(channel_id);
  }

  async setActiveSessionForChannel(channel_id: string, session_id: string): Promise<void> {
    this.#channels_sessions.set(channel_id, session_id);
    this.#sessions_channels.set(session_id, channel_id);
  }

};
