
import { updateNote } from "../database/tables/notes.js";
import { text } from "../format.js";
import { type NotesToolServer } from "../server.js";

const UPDATE_NAME = 'update';

const UPDATE_DESC = `
Replaces the title and/or the content of a note. Use the append tool to add to
the existing content instead.
`.trim();

interface UpdateParams {
  id: number;
  title?: string;
  content?: string;
}

export const registerUpdate = (server: NotesToolServer) => {
  server.addTool<UpdateParams>(UPDATE_NAME, UPDATE_DESC, async ({ id, title, content }) => {
    if (title === undefined && content === undefined) {
      throw new Error('Nothing to update: provide a title and/or content');
    }
    if (!await updateNote(server.db, id, { title, content })) {
      throw new Error(`Note #${id} not found`);
    }
    server.scheduleEmbedding();
    return text(`Note #${id} updated`);
  });
};
