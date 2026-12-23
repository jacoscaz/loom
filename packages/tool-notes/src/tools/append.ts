
import { appendToNote } from "../database/tables/notes.js";
import { text } from "../format.js";
import { type NotesToolServer } from "../server.js";

const APPEND_NAME = 'append';

const APPEND_DESC = `Appends a new paragraph to the content of a note.`;

interface AppendParams {
  id: number;
  content: string;
}

export const registerAppend = (server: NotesToolServer) => {
  server.addTool<AppendParams>(APPEND_NAME, APPEND_DESC, async ({ id, content }) => {
    if (!await appendToNote(server.db, id, content)) {
      throw new Error(`Note #${id} not found`);
    }
    server.scheduleEmbedding();
    // A reminder notifies once per state of the note: appending re-arms it.
    server.scheduleReminder();
    return text(`Content appended to note #${id}`);
  });
};
