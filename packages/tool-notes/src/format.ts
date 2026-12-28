
import { type TextBlock } from "@loom/lib-proto";
import { ellipsisAround } from "@loom/lib-utils";
import { type Note } from "./database/tables/notes.js";

const PREVIEW_LENGTH = 100;

export const text = (data: string): TextBlock[] => [{ type: 'data', mime: 'text/plain', data }];

const formatWithBody = (note: Note, body: string): string => [
  `## Note #${note.id} - ${note.title}`,
  ``,
  `- created: ${note.created_at.toISOString()}`,
  `- updated: ${note.updated_at.toISOString()}`,
  ...(note.reminder ? [`- reminder: ${note.reminder}${note.reminded_at ? ` (last notified: ${note.reminded_at.toISOString()})` : ''}`] : []),
  ``,
  body,
].join('\n');

export const formatNote = (note: Note): string => formatWithBody(note, note.content);

/** Previews are windowed around `highlight`, if the note contains it. */
export const formatPreview = (note: Note, highlight: string = ''): string => {
  return formatWithBody(note, ellipsisAround(note.content, highlight, PREVIEW_LENGTH));
};
