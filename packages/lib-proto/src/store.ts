
import { type ToolRespBlock } from "./blocks/index.js";
import { type Message } from "./messages.js";

export interface ActivationOutput {
  message: Message;
  /**
   * False for messages the model must still see, i.e. tool responses: they
   * trigger the next activation.
   */
  processed: boolean;
}

/** Tokens used by a single activation, as reported by the inference provider. */
export interface ActivationUsage {
  /** Size of the entire prompt, including its cached share. */
  input_size: number;
  /** Share of `input_size` that was read from the provider's cache. */
  cached_size: number;
  output_size: number;
}

export interface ActivationResult {
  output: ActivationOutput[];
  usage: ActivationUsage;
}

export interface ActivationHandler {
  (history: Message[]): Promise<ActivationResult>
}

export interface SessionMetrics {
  /** When the latest activation completed, null if there was none. */
  activated_at: Date | null;
  /** Prompt size of the latest activation, i.e. how large the session is. */
  prompt_size: number;
  /** Total input tokens across all activations, including cached ones. */
  input_tokens_count: number;
  /** Total input tokens read from the provider's cache. */
  cached_tokens_count: number;
  /** Total output tokens across all activations. */
  output_tokens_count: number;
}

export interface CompactionHandler {
  (history: Message[]): Promise<Message>
}

/**
 * - interactive: long-lived, talks to users or other external parties;
 * - background: child session running a task on behalf of its parent;
 * - compaction: child session summarizing the history of its parent.
 */
export type SessionType =
  | 'interactive'
  | 'background'
  | 'compaction';

/**
 * Models a persistence layer that stores session information, allowing
 * sessions to survive process restarts and generally persist over time.
 */
export interface Store {

  open(): void | Promise<void>;
  close(): void | Promise<void>;

  /**
   * Ensures that a session with the given ID exists in the store.
   * Creates a new session if one does not exist already. The type, which
   * defaults to 'interactive', only applies to newly created sessions.
   */
  ensureSession(session_id: string | null | undefined, channel_id: string | null | undefined, type?: SessionType): Promise<string>;

  insertMessage(session_id: string, message: Message): Promise<void>;

  /**
   * Returns a list of session IDs that have unprocessed messages, optionally
   * limited to sessions of the given type.
   */
  getIDsOfSessionsWithUnprocessedMessages(type?: SessionType): Promise<string[]>;

  /**
   * Returns the messages for the given session ID.
   */
  getSessionMessages(session_id: string): Promise<Message[]>;

  /**
   * Returns the metrics of the given session, if it exists.
   */
  getSessionMetrics(session_id: string): Promise<SessionMetrics | undefined>;

  /**
   * Returns the ID of the channel the given session is bound to, if any.
   */
  getSessionChannel(session_id: string): Promise<string | undefined>;

  /**
   * Returns the type of the given session, if it exists.
   */
  getSessionType(session_id: string): Promise<SessionType | undefined>;

  /**
   * Returns the session ID for the given channel, if one exists.
   */
  getActiveSessionForChannel(channel_id: string): Promise<string | undefined>;

  /**
   * Associates the given channel with the given session ID.
   */
  setActiveSessionForChannel(channel_id: string, session_id: string): Promise<void>;

  /**
   * Applies the given handler to the messages for the given session ID,
   * processing them as necessary. The output of the handler is stored
   * together with the updated metrics of the session. If the handler throws,
   * both the history and the metrics are left untouched.
   */
  getMessagesForActivation(session_id: string, handler: ActivationHandler): Promise<boolean>;

  /**
   * Replaces the response to a tool call within the unprocessed messages of
   * the given session. Activations store a provisional response to each call
   * before any tool runs, so that calls are answered even if the process dies
   * while running them. Throws if there is no such response.
   */
  setToolResponse(session_id: string, response: ToolRespBlock): Promise<void>;

  /**
   * Replaces the oldest processed messages of the given session with the one
   * returned by the handler, which takes their place at the start of the
   * history. Returns false, without calling the handler, if there is nothing
   * to compact. If the handler throws, the history is left untouched.
   *
   * At least the newest `keep_recent` processed messages are preserved: see
   * getCompactionLength().
   */
  getMessagesForCompaction(session_id: string, keep_recent: number, handler: CompactionHandler): Promise<boolean>;
}
