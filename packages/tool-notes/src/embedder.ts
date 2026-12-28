
import { type AbstractEmbeddingModel } from "@loom/lib-models";
import { errToString } from "@loom/lib-utils";
import { type Logger } from "pinetto";
import { type DB } from "./database/client.js";
import { type PendingNote, selectNotesToEmbed, setNoteEmbedding } from "./database/tables/notes.js";

const BATCH_SIZE = 20;

/**
 * Computes missing embeddings in the background: whenever trigger() is
 * called and, to recover from failures, at regular intervals.
 */
export class Embedder {

  #db: DB;
  #model: AbstractEmbeddingModel;
  #logger: Logger;
  #timer: NodeJS.Timeout;
  #running = false;
  #rerun = false;
  #stopped = false;

  constructor(db: DB, model: AbstractEmbeddingModel, logger: Logger, interval_ms: number) {
    this.#db = db;
    this.#model = model;
    this.#logger = logger;
    this.#timer = setInterval(() => this.trigger(), interval_ms);
  }

  stop() {
    this.#stopped = true;
    clearInterval(this.#timer);
  }

  trigger() {
    if (this.#running) {
      this.#rerun = true;
      return;
    }
    this.#running = true;
    this.#run().finally(() => {
      this.#running = false;
    });
  }

  async #run(): Promise<void> {
    try {
      do {
        this.#rerun = false;
        // Moving past failed notes, rather than always picking the first
        // ones, prevents them from starving the others.
        let last_id = 0;
        while (!this.#stopped) {
          const notes = await selectNotesToEmbed(this.#db, last_id, BATCH_SIZE);
          if (notes.length === 0) break;
          await this.#embed(notes);
          last_id = notes[notes.length - 1]!.id;
        }
      } while (this.#rerun && !this.#stopped);
    } catch (err) {
      if (!this.#stopped) {
        this.#logger.error('failed to compute embeddings, will retry: %s', errToString(err));
      }
    }
  }

  async #embed(notes: PendingNote[]): Promise<void> {
    let embeddings: number[][];
    try {
      embeddings = (await this.#model.embedBatch(notes.map(n => n.text))).map(r => r.embedding);
    } catch (err) {
      if (notes.length === 1) throw err;
      return await this.#embedOneByOne(notes);
    }
    for (const [i, note] of notes.entries()) {
      if (this.#stopped) return;
      await setNoteEmbedding(this.#db, note, embeddings[i]!);
    }
  }

  /**
   * A single unacceptable note (e.g. too long for the model) fails its whole
   * batch. If every note fails the model is likely down: throws.
   */
  async #embedOneByOne(notes: PendingNote[]): Promise<void> {
    let last_err: unknown;
    let failed = 0;
    for (const note of notes) {
      if (this.#stopped) return;
      let embedding: number[];
      try {
        embedding = (await this.#model.embed(note.text)).embedding;
      } catch (err) {
        this.#logger.warn('failed to embed note %d: %s', note.id, errToString(err));
        last_err = err;
        failed += 1;
        continue;
      }
      if (this.#stopped) return;
      await setNoteEmbedding(this.#db, note, embedding);
    }
    if (failed === notes.length) throw last_err;
  }

}
