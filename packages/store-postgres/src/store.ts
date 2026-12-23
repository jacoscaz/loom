
import {
  type ActivationHandler,
  type ActiveSession,
  type CompactionHandler,
  type Message,
  type SessionMetrics,
  type SessionType,
  type Store,
  type ToolRespBlock,
} from "@loom/lib-proto";
import { type DB, type PostgresOpts, getDB } from "./database/client.js";
import { upsertSession, selectActiveSessionForChannel, selectActiveSessions, selectSessionChannel, selectSessionMetrics, selectSessionType, selectSessionsWithUnprocessedMessages, updateActiveSessionForChannel } from "./database/tables/sessions.js";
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

  async upsertSession(tool_server: string, channel_id: string, session_type: SessionType, session_id?: string, description?: string): Promise<{ id: string; description: string | null }> {
    return await upsertSession(this.#safeDb(), tool_server, channel_id, session_type, session_id, description);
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

  async getSessionsWithUnprocessedMessages(type?: SessionType): Promise<{ session_id: string; channel_id: string; tool_server: string; session_type: SessionType }[]> {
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

  async getActiveSessionForChannel(channel_id: string): Promise<{ session_id: string; channel_id: string; tool_server: string; session_type: SessionType } | undefined> {
    return await selectActiveSessionForChannel(this.#safeDb(), channel_id);
  }

  async getActiveSessions(type?: SessionType): Promise<ActiveSession[]> {
    return await selectActiveSessions(this.#safeDb(), type);
  }

  async setActiveSessionForChannel(channel_id: string, session_id: string): Promise<void> {
    await updateActiveSessionForChannel(this.#safeDb(), channel_id, session_id);
  }

};
