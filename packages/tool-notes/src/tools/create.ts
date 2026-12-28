
import { insertNote } from "../database/tables/notes.js";
import { validateReminder } from "../reminders.js";
import { text } from "../format.js";
import { type NotesToolServer } from "../server.js";

const CREATE_NAME = 'create';

const CREATE_DESC = `
Creates a note. Notes persist across sessions: use them for anything worth
remembering, such as decisions, observations, plans, analyses and reference
material.

A reminder can be set with either an ISO 8601 datetime (e.g.
"2026-12-31T09:00:00Z") or a cron pattern (e.g. "0 9 * * 1" for Mondays at
9am). Whenever it falls due, a reminder event arrives with the note's content:
once for datetimes, at every match for cron patterns.
`.trim();

interface CreateParams {
  title: string;
  content: string;
  reminder?: string;
}

export const registerCreate = (server: NotesToolServer) => {
  server.addTool<CreateParams>(CREATE_NAME, CREATE_DESC, async ({ title, content, reminder }) => {
    if (reminder !== undefined) validateReminder(reminder);
    const id = await insertNote(server.db, title, content, reminder ?? null);
    server.scheduleEmbedding();
    if (reminder !== undefined) server.scheduleReminder();
    return text(`Note #${id} created`);
  });
};
