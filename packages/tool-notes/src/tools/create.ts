
import { insertNote } from "../database/tables/notes.js";
import { text } from "../format.js";
import { type NotesToolServer } from "../server.js";

const CREATE_NAME = 'create';

const CREATE_DESC = `
Creates a note. Notes persist across sessions: use them for anything worth
remembering, such as decisions, observations, plans, analyses and reference
material.
`.trim();

interface CreateParams {
  title: string;
  content: string;
}

export const registerCreate = (server: NotesToolServer) => {
  server.addTool<CreateParams>(CREATE_NAME, CREATE_DESC, async ({ title, content }) => {
    const id = await insertNote(server.db, title, content);
    server.scheduleEmbedding();
    return text(`Note #${id} created`);
  });
};
