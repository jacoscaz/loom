
import { deleteNote } from "../database/tables/notes.js";
import { text } from "../format.js";
import { type NotesToolServer } from "../server.js";

const DELETE_NAME = 'delete';

const DELETE_DESC = `Deletes a note.`;

interface DeleteParams {
  id: number;
}

export const registerDelete = (server: NotesToolServer) => {
  server.addTool<DeleteParams>(DELETE_NAME, DELETE_DESC, async ({ id }) => {
    if (!await deleteNote(server.db, id)) {
      throw new Error(`Note #${id} not found`);
    }
    return text(`Note #${id} deleted`);
  });
};
