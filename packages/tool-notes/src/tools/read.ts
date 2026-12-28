
import { selectNote } from "../database/tables/notes.js";
import { formatNote, text } from "../format.js";
import { type NotesToolServer } from "../server.js";

const READ_NAME = 'read';

const READ_DESC = `Returns the full content of a note.`;

interface ReadNoteParams {
  id: number;
}

export const registerRead = (server: NotesToolServer) => {
  server.addTool<ReadNoteParams>(READ_NAME, READ_DESC, async ({ id }) => {
    const note = await selectNote(server.db, id);
    if (!note) {
      throw new Error(`Note #${id} not found`);
    }
    return text(formatNote(note));
  });
};
