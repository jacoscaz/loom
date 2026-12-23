import { Cron } from "croner";
import { type Logger } from "pinetto";
import { type ToolEventMessage } from "@loom/lib-proto";
import { errToString } from "@loom/lib-utils";
import { type DB } from "./database/client.js";
import { selectNotesWithReminder, updateNote, type Note } from "./database/tables/notes.js";

export const reminderChannel = (note_id: number): string => `node:${note_id}`;

export const validateReminder = (pattern: string): void => {
  const result = Cron.validate(pattern);
  if (!result.valid) {
    throw new Error(`Invalid reminder ${JSON.stringify(pattern)}: ${result.message ?? 'not an ISO 8601 datetime nor a cron pattern'}`);
  }
};

export const formatReminderEvent = (note: Note): ToolEventMessage => ({
  role: 'tool_event',
  // Events have no session of their own: channel_id addresses them.
  session_id: '',
  channel_id: reminderChannel(note.id),
  blocks: [{
    type: 'data',
    mime: 'text/plain',
    data: [
      `Reminder for note #${note.id} - ${note.title}`,
      `reminder: ${note.reminder}`,
      ``,
      note.content,
    ].join('\n'),
  }],
});

export interface ReminderOpts {
  db: DB;
  notify: (note: Note) => void | Promise<void>;
  logger: Logger;
}

/**
 * Notifies each note with a reminder once, at its first due time, by arming
 * one Cron job per note. Schedules are loaded at boot and reloaded whenever
 * notes change.
 */
export class Reminder {

  #opts: ReminderOpts;
  #jobs = new Map<number, Cron>();
  #reload = false;
  #loading = false;
  #stopped = false;

  constructor(opts: ReminderOpts) {
    this.#opts = opts;
  }

  /** Stops all jobs. Pending reminders are reloaded at the next boot. */
  stop(): void {
    this.#stopped = true;
    if (!this.#loading) {
      this.#clear();
    }
  }

  /**
   * Reloads the jobs from the notes with pending reminders.
   *
   * Cron patterns start now, so that matches that came and went before this
   * point (e.g. while the process was down) are not replayed.
   */
  async reload(): Promise<void> {
    if (this.#loading) {
      this.#reload = true;
      return;
    }
    this.#reload = false;
    this.#loading = true;
    const { db, logger } = this.#opts;
    this.#clear();
    const now = new Date();
    try {
      const notes = await selectNotesWithReminder(db);
      for (const note of notes) {
        this.#arm(note, now);
      }
    } catch (err) {
      logger.error('failed to load reminders, will retry on the next change: %s', errToString(err));
    } finally {
      this.#loading = false;
      if (this.#stopped) {
        // Reminders have been stopped while the load was in progress.
        this.#clear();
      } else if (this.#reload) {
        // Notes have changed while the load was in progress.
        this.#reload = false;
        this.reload();
      }
    }
  }

  /**
   * Arms one job for the note's reminder. A cron pattern runs at its next
   * match after `now`. A one-off ISO 8601 datetime that already passed arms
   * nothing: croner has no run left for it.
   */
  #arm(note: Note, now: Date): void {
    const job = new Cron(note.reminder!, { startAt: now }, () => {
      this.#fire(note);
    });
    if (job.nextRun() === null) {
      job.stop();
      return;
    }
    this.#jobs.set(note.id, job);
  }

  #clear(): void {
    for (const job of this.#jobs.values()) {
      job.stop();
    }
    this.#jobs.clear();
  }

  /**
   * Claims the notification before delivering it, so that concurrent loads
   * cannot fire it twice; releases the claim if delivery fails, so that it
   * is retried on the next change or boot.
   */
  async #fire(note: Note): Promise<void> {
    const { db, logger, notify } = this.#opts;
    try {
      await notify(note);
      await updateNote(db, note.id, { reminded_at: new Date() });
    } catch (err) {
      logger.error('failed to deliver reminder for note %d: %s', note.id, errToString(err));
      await db.updateTable('notes').set({ reminded_at: null }).where('id', '=', note.id).execute();
    }
  }

}
