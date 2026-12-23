
import { updateNote } from "../database/tables/notes.js";
import { validateReminder } from "../reminders.js";
import { text } from "../format.js";
import { type NotesToolServer } from "../server.js";

const UPDATE_NAME = 'update';

const UPDATE_DESC = `
Replaces the title and/or the content of a note. Use the append tool to add to
the existing content instead.

Also sets or clears the note's reminder, given as either an ISO 8601 datetime
(e.g. "2026-12-31T09:00:00Z") or a cron pattern (e.g. "0 9 * * 1"). Pass null
to clear it. Changing the title or the content re-arms the reminder: a
reminder notifies once.
`.trim();

interface UpdateParams {
  id: number;
  title?: string;
  content?: string;
  reminder?: string | null;
}

export const registerUpdate = (server: NotesToolServer) => {
  server.addTool<UpdateParams>(UPDATE_NAME, UPDATE_DESC, async ({ id, title, content, reminder }) => {
    if (title === undefined && content === undefined && reminder === undefined) {
      throw new Error('Nothing to update: provide a title, content and/or reminder');
    }
    if (typeof reminder === 'string') validateReminder(reminder);
    if (!await updateNote(server.db, id, { title, content, reminder })) {
      throw new Error(`Note #${id} not found`);
    }
    server.scheduleEmbedding();
    // A reminder notifies once per state of the note: the update re-arms it.
    server.scheduleReminder();
    return text(`Note #${id} updated`);
  });
};
