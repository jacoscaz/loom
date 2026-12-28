
import { countNotes, listNotes, searchNotes } from "../database/tables/notes.js";
import { formatPreview, text } from "../format.js";
import { type NotesToolServer } from "../server.js";

const QUERY_NAME = 'query';

const QUERY_DESC = `
Searches or lists notes. Returns previews: use the read tool to get the full
content of a note.

- search: hybrid semantic and full-text search, most relevant notes first
- match: only include notes containing this exact text (case-insensitive)
- from, to: only include notes created within these dates (ISO 8601)
- order_col, order_dir: ordering when not searching (default: created_at, asc)
- offset, limit: pagination (default: 0, 10)

Usage:

// Find notes about a topic
{ "search": "how do we deploy the website" }

// List the most recently updated notes
{ "order_col": "updated_at", "order_dir": "desc" }
`.trim();

interface QueryParams {
  search?: string;
  match?: string;
  from?: string;
  to?: string;
  order_col?: 'created_at' | 'updated_at';
  order_dir?: 'asc' | 'desc';
  offset?: number;
  limit?: number;
}

const parseDate = (name: string, value?: string): Date | undefined => {
  if (!value) return undefined;
  const date = new Date(value);
  if (isNaN(date.valueOf())) {
    throw new Error(`Invalid ${name} (expected ISO 8601)`);
  }
  return date;
};

const parseCount = (name: string, value: number): number => {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`Invalid ${name} (expected a non-negative integer)`);
  }
  return value;
};

export const registerQuery = (server: NotesToolServer) => {
  server.addTool<QueryParams>(QUERY_NAME, QUERY_DESC, async (params) => {
    const search = params.search?.trim();
    const filters = {
      match: params.match,
      from: parseDate('from', params.from),
      to: parseDate('to', params.to),
    };
    const page = {
      offset: parseCount('offset', params.offset ?? 0),
      limit: parseCount('limit', params.limit ?? 10),
    };
    const notes = search
      ? await searchNotes(server.db, { ...filters, ...page, search, embedding: await server.embedQuery(search) })
      : await listNotes(server.db, {
        ...filters,
        ...page,
        order_col: params.order_col ?? 'created_at',
        order_dir: params.order_dir ?? 'asc',
      });
    const count = await countNotes(server.db, filters);
    return text([
      `# Notes`,
      `Showing ${notes.length} of ${count}${search ? ', by relevance' : ''}.`,
      ...notes.map(note => formatPreview(note, params.match || search)),
    ].join('\n\n'));
  });
};
