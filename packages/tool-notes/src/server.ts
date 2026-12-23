
import { type AbstractEmbeddingModel } from "@loom/lib-models";
import { ToolServerV2 } from "@loom/lib-tools";
import { errToString } from "@loom/lib-utils";
import { type Logger } from "pinetto";
import { alignEmbeddingDimensions } from "./database/alignment.js";
import { type DB, getDB, type NotesPostgresOpts } from "./database/client.js";
import { Embedder } from "./embedder.js";
import { formatReminderEvent, Reminder, reminderChannel } from "./reminders.js";
import { registerAppend } from "./tools/append.js";
import { registerCreate } from "./tools/create.js";
import { registerDelete } from "./tools/delete.js";
import { registerQuery } from "./tools/query.js";
import { registerRead } from "./tools/read.js";
import { registerUpdate } from "./tools/update.js";
import { registerSkills } from "./skills.js";

export interface NotesToolServerOpts {
  embedding_model: AbstractEmbeddingModel;
  postgres: NotesPostgresOpts;
  logger: Logger;
  /** How often to retry computing missing embeddings. Default: 60s. */
  embed_interval_ms?: number;
}

export class NotesToolServer extends ToolServerV2 {

  #opts: NotesToolServerOpts;
  #db?: Awaited<ReturnType<typeof getDB>>;
  #embedder?: Embedder;
  #reminder?: Reminder;

  constructor(opts: NotesToolServerOpts) {
    super('notes');
    this.#opts = opts;
    registerQuery(this);
    registerRead(this);
    registerCreate(this);
    registerUpdate(this);
    registerAppend(this);
    registerDelete(this);
    registerSkills(this);
  }

  override async start(): Promise<void> {
    if (this.#db) return;
    const { embedding_model, postgres, logger, embed_interval_ms = 60_000 } = this.#opts;
    const db = await getDB({ ...postgres, logger });
    try {
      await alignEmbeddingDimensions(db, embedding_model.dimensions, logger);
    } catch (err) {
      await db.destroy();
      throw err;
    }
    this.#db = db;
    this.#embedder = new Embedder(db, embedding_model, logger, embed_interval_ms);
    this.#embedder.trigger();
    this.#reminder = new Reminder({
      db,
      logger,
      notify: note => this.sendAsyncToolServerMessage(formatReminderEvent(note), {
        tool_server: this.name,
        channel_id: reminderChannel(note.id),
        session_type: 'background',
      }),
    });
    this.#reminder.reload();
  }

  override async stop(): Promise<void> {
    const db = this.#db;
    this.#embedder?.stop();
    this.#embedder = undefined;
    this.#reminder?.stop();
    this.#reminder = undefined;
    this.#db = undefined;
    await db?.destroy();
  }

  /**
   * Reminder sessions are background and non-interactive: nobody is around
   * to read the agent's messages, so there is no sink to deliver them to.
   * Message flow is one-way here (reminder event -> session), not a chat.
   * However, the agent might think and talk to itself in the process of
   * handling the reminder and thus we must override this method to prevent
   * the default behavior (which would be to throw an exception due to a
   * message being potentially ignored by mistake).
   */
  override async receiveAsyncAgentMessage(): Promise<void> {
    // intentionally ignored
  }

  /** @internal */
  get db(): DB {
    if (!this.#db) throw new Error('notes server not started');
    return this.#db;
  }

  /**
   * To be called after creating or changing notes. Embeddings are computed
   * in the background: until then, notes can only be found lexically.
   *
   * @internal
   */
  scheduleEmbedding(): void {
    this.#embedder?.trigger();
  }

  /**
   * To be called after creating or changing notes with a reminder: reloads
   * the reminder schedules in the background.
   *
   * @internal
   */
  scheduleReminder(): void {
    this.#reminder?.reload();
  }

  /**
   * Returns undefined on failure: search degrades to lexical only.
   *
   * @internal
   */
  async embedQuery(text: string): Promise<number[] | undefined> {
    try {
      return (await this.#opts.embedding_model.embed(text)).embedding;
    } catch (err) {
      this.#opts.logger.warn('failed to embed query, using lexical search only: %s', errToString(err));
      return undefined;
    }
  }

}
