
import {
  type ActivationHandler,
  type CompactionHandler,
  type Message,
  type SessionMetrics,
  type SessionType,
  type Store,
  type ToolRespBlock,
} from "@loom/lib-proto";
import { type DB, type PostgresOpts, getDB } from "./database/client.js";
import { ensureSession, selectActiveSessionForChannel, selectSessionChannel, selectSessionMetrics, selectSessionType, selectSessionsWithUnprocessedMessages, updateActiveSessionForChannel } from "./database/tables/sessions.js";
import { insertMessage, selectHistory, selectMessagesForActivation, selectMessagesForCompaction, toMessage, updateToolResponse } from "./database/tables/messages.js";

import { type Logger } from "pinetto";

export class PostgresStore implements Store {

  #db?: DB;
  #opts: PostgresOpts;
  #logger: Logger;

  constructor(opts: PostgresOpts, logger: Logger) {
    this.#opts = opts;
    this.#logger = logger;
  }

  async open(): Promise<void> {
    this.#db = await getDB(this.#opts);
  }

  async close(): Promise<void> {
    await this.#db?.destroy();
    this.#db = undefined;
  }

  #safeDb() {
    if (!this.#db) throw new Error("Database not open");
    return this.#db;
  }

  async ensureSession(id: string, channel_id: string | null | undefined, type?: SessionType): Promise<string> {
    return await ensureSession(this.#safeDb(), id, channel_id, type);
  }

  async insertMessage(session_id: string, message: Message): Promise<void> {
    await insertMessage(this.#safeDb(), session_id, message);
  }

  async getSessionMessages(session_id: string): Promise<Message[]> {
    return (await selectHistory(this.#safeDb(), session_id)).map(toMessage);
  }

  async getMessagesForActivation(session_id: string, handler: ActivationHandler): Promise<boolean> {
    return await selectMessagesForActivation(this.#safeDb(), session_id, handler);
  }

  async setToolResponse(session_id: string, response: ToolRespBlock): Promise<void> {
    await updateToolResponse(this.#safeDb(), session_id, response);
  }

  async getMessagesForCompaction(session_id: string, keep_recent: number, handler: CompactionHandler): Promise<boolean> {
    return await selectMessagesForCompaction(this.#safeDb(), session_id, keep_recent, handler);
  }

  async getIDsOfSessionsWithUnprocessedMessages(type?: SessionType): Promise<string[]> {
    return await selectSessionsWithUnprocessedMessages(this.#safeDb(), type);
  }

  async getSessionMetrics(session_id: string): Promise<SessionMetrics | undefined> {
    return await selectSessionMetrics(this.#safeDb(), session_id);
  }

  async getSessionChannel(session_id: string): Promise<string | undefined> {
    return await selectSessionChannel(this.#safeDb(), session_id);
  }

  async getSessionType(session_id: string): Promise<SessionType | undefined> {
    return await selectSessionType(this.#safeDb(), session_id);
  }

  async getActiveSessionForChannel(channel_id: string): Promise<string | undefined> {
    return await selectActiveSessionForChannel(this.#safeDb(), channel_id);
  }

  async setActiveSessionForChannel(channel_id: string, session_id: string): Promise<void> {
    await updateActiveSessionForChannel(this.#safeDb(), channel_id, session_id);
  }

};
