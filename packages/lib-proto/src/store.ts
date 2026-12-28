
import { type ToolRespBlock } from "./blocks/index.js";
import { type ToolEventMessage, type ToolRespMessage, type AgentMessage, type Message } from "./messages.js";

export interface ActivationOutput {
  message: AgentMessage | ToolRespMessage | ToolEventMessage;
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

export interface ActiveSession {
  session_id: string;
  channel_id: string;
  tool_server: string;
  session_type: SessionType;
  /** Who or what is on the other side of the channel, if known. */
  description: string | null;
  /** When the latest activation completed, null if there was none. */
  activated_at: Date | null;
}

/**
 * Models a persistence layer that stores session information, allowing
 * sessions to survive process restarts and generally persist over time.
 */
export interface Store {

  open(): void | Promise<void>;
  close(): void | Promise<void>;

  insertMessage(session_id: string, message: Message): Promise<void>;


  /**
   * Returns the session ID for the session that matches the given channel,
   * tool server and session type. If no such session exists a new one will
   * be created. Sessions that match the channel_id but have a different
   * tool_server or type will be ignored and the new session will be set as
   * the active session for that channel. The description, if given, replaces
   * that of the session. Returns the session and its description as of the
   * upsert: the one just given, or the one stored earlier (null if none).
   */
  upsertSession(tool_server: string, channel_id: string, type: SessionType, session_id?: string, description?: string): Promise<{ id: string; description: string | null }>;

  /**
   * Returns a list of session information for sessions that have unprocessed
   * messages, optionally limited to sessions of the given type. Returns only
   * sessions set as active for their respective given channel.
   */
  getSessionsWithUnprocessedMessages(type?: SessionType): Promise<{ session_id: string; channel_id: string; tool_server: string; session_type: SessionType }[]>;

  /**
   * Returns information about the active session of the given channel, if any.
   */
  getActiveSessionForChannel(channel_id: string): Promise<{ session_id: string; channel_id: string; tool_server: string; session_type: SessionType } | undefined>;

  /**
   * Returns the active session of each channel, optionally limited to sessions
   * of the given type. The most recently activated ones come first.
   */
  getActiveSessions(type?: SessionType): Promise<ActiveSession[]>;

  /**
   * Returns the messages for the given session ID.
   */
  getSessionMessages(session_id: string): Promise<Message[]>;

  /**
   * Returns the metrics of the given session, if it exists.
   */
  getSessionMetrics(session_id: string): Promise<SessionMetrics | undefined>;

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
