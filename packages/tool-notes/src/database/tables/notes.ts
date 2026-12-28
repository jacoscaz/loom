
import type { ColumnType, Generated, GeneratedAlways, SelectQueryBuilder } from "kysely";
import { rrfFuseResults } from "@loom/lib-utils";
import { type DB, sql } from "../client.js";
import type { Tables } from "../tables.js";

export interface DBNote {
  id: GeneratedAlways<number>;
  title: string;
  content: string;
  /** Title and content: what gets searched and embedded. */
  text: GeneratedAlways<string>;
  /** NULL when yet to be computed. */
  embedding: ColumnType<string | null, never, string | null>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  deleted_at: Date | null;
  /** Croner pattern: ISO 8601 datetime (once) or cron expression (recurring). NULL: no reminder. */
  reminder: string | null;
  /** When the reminder last notified, if it did since the note was last appended to. */
  reminded_at: Date | null;
}

export interface Note {
  id: number;
  title: string;
  content: string;
  created_at: Date;
  updated_at: Date;
  reminder: string | null;
  reminded_at: Date | null;
}

const NOTE_COLUMNS = ['id', 'title', 'content', 'created_at', 'updated_at', 'reminder', 'reminded_at'] as const;

/** Minimum number of candidates each search leg contributes to the fusion. */
const MIN_CANDIDATES = 50;

const sqlVector = (embedding: number[]) => sql<string>`${JSON.stringify(embedding)}::vector`;

const containsPattern = (term: string) => `%${term.replace(/[%_\\]/g, '\\$&')}%`;

// ============================================================================
//                                   Queries
// ============================================================================

export interface NoteFilters {
  from?: Date;
  to?: Date;
  /** Case-insensitive substring. */
  match?: string;
}

const applyFilters = (
  query: SelectQueryBuilder<Tables, 'notes', {}>,
  { from, to, match }: NoteFilters,
) => {
  query = query.where('deleted_at', 'is', null);
  if (from) query = query.where('created_at', '>=', from);
  if (to) query = query.where('created_at', '<=', to);
  if (match) query = query.where('text', 'ilike', containsPattern(match));
  return query;
};

export const countNotes = async (db: DB, filters: NoteFilters): Promise<number> => {
  const { count } = await applyFilters(db.selectFrom('notes'), filters)
    .select(eb => eb.fn.countAll<number>().as('count'))
    .executeTakeFirstOrThrow();
  return count;
};

export const selectNote = async (db: DB, id: number): Promise<Note | undefined> => {
  return await db.selectFrom('notes')
    .where('id', '=', id)
    .where('deleted_at', 'is', null)
    .select(NOTE_COLUMNS)
    .executeTakeFirst();
};

export interface ListNotesOpts extends NoteFilters {
  offset: number;
  limit: number;
  order_col: 'created_at' | 'updated_at';
  order_dir: 'asc' | 'desc';
}

export const listNotes = async (db: DB, opts: ListNotesOpts): Promise<Note[]> => {
  return await applyFilters(db.selectFrom('notes'), opts)
    .orderBy(opts.order_col, opts.order_dir)
    .orderBy('id', opts.order_dir)
    .offset(opts.offset)
    .limit(opts.limit)
    .select(NOTE_COLUMNS)
    .execute();
};

export interface SearchNotesOpts extends NoteFilters {
  search: string;
  /** Embedding of `search`. Without it, the search is lexical only. */
  embedding?: number[];
  offset: number;
  limit: number;
}

/**
 * Hybrid search. Fuses up to three rankings via Reciprocal Rank Fusion:
 *
 * - lexical (BM25);
 * - verbatim: notes containing the search phrase word-for-word, oldest
 *   first, so that exact presence beats semantic adjacency and the origin
 *   of a phrase beats later quotes of it;
 * - semantic (cosine distance), if an embedding is provided.
 */
export const searchNotes = async (db: DB, opts: SearchNotesOpts): Promise<Note[]> => {
  const { search, embedding, offset, limit } = opts;
  // Pagination applies to the fused ranking, not to the individual legs.
  const candidates = Math.max(offset + limit, MIN_CANDIDATES);
  const base = applyFilters(db.selectFrom('notes'), opts).select(NOTE_COLUMNS).limit(candidates);
  // pg_textsearch only detects the index if the query is a literal. Scores
  // are negative, lower is better, zero means no match.
  const bm25 = sql<number>`text <@> ${sql.lit(search)}`;
  const legs = [
    base.where(bm25, '<', 0).orderBy(bm25).orderBy('created_at').execute(),
    base.where('text', 'ilike', containsPattern(search)).orderBy('created_at').execute(),
  ];
  if (embedding) {
    legs.push(base
      .where('embedding', 'is not', null)
      .orderBy(sql`embedding <=> ${sqlVector(embedding)}`)
      .execute());
  }
  const fused = await rrfFuseResults(await Promise.all(legs), note => note.id, offset + limit);
  return fused.slice(offset);
};

export const selectNotesWithReminder = async (db: DB): Promise<(Note & { reminder: string; })[]> => {
  const notes = await db.selectFrom('notes')
    .where('reminder', 'is not', null)
    .where('deleted_at', 'is', null)
    .selectAll()
    .execute();
  return notes as (Note & { reminder: string; })[];
};

// ============================================================================
//                                  Mutations
// ============================================================================

export interface NoteChanges {
  title?: string;
  content?: string;
  reminder?: string | null;
  reminded_at?: Date | null;
}

export const insertNote = async (db: DB, title: string, content: string, reminder: string | null = null): Promise<number> => {
  const { id } = await db.insertInto('notes')
    .values({ title, content, reminder })
    .returning('id')
    .executeTakeFirstOrThrow();
  return id;
};

/**
 * Changing the title or the content re-embeds the note and resets the
 * reminder: a notification belongs to one state of the note. Changing only
 * the reminder leaves the embedding alone.
 */
export const updateNote = async (db: DB, id: number, changes: NoteChanges): Promise<boolean> => {
  const { title, content, reminder, reminded_at } = changes;
  const row = await db.updateTable('notes')
    .set({
      title,
      content,
      reminder,
      embedding: title === undefined && content === undefined ? undefined : null,
      reminded_at,
      updated_at: sql`now()`,
    })
    .where('id', '=', id)
    .where('deleted_at', 'is', null)
    .returning('id')
    .executeTakeFirst();
  return row !== undefined;
};

export const appendToNote = async (db: DB, id: number, content: string): Promise<boolean> => {
  const row = await db.updateTable('notes')
    .set({
      content: sql<string>`content || E'\\n\\n' || ${content}::text`,
      embedding: null,
      reminded_at: null,
      updated_at: sql`now()`,
    })
    .where('id', '=', id)
    .where('deleted_at', 'is', null)
    .returning('id')
    .executeTakeFirst();
  return row !== undefined;
};

/** Soft-deletes a note. */
export const deleteNote = async (db: DB, id: number): Promise<boolean> => {
  const row = await db.updateTable('notes')
    .set({ deleted_at: sql`now()` })
    .where('id', '=', id)
    .where('deleted_at', 'is', null)
    .returning('id')
    .executeTakeFirst();
  return row !== undefined;
};

// ============================================================================
//                                 Embeddings
// ============================================================================

export interface PendingNote {
  id: number;
  text: string;
}

export const selectNotesToEmbed = async (db: DB, after_id: number, limit: number): Promise<PendingNote[]> => {
  return await db.selectFrom('notes')
    .where('embedding', 'is', null)
    .where('deleted_at', 'is', null)
    .where('id', '>', after_id)
    .orderBy('id')
    .limit(limit)
    .select(['id', 'text'])
    .execute();
};

/**
 * Stores the embedding of a note, unless the note changed while the
 * embedding was being computed.
 */
export const setNoteEmbedding = async (db: DB, note: PendingNote, embedding: number[]): Promise<void> => {
  await db.updateTable('notes')
    .set({ embedding: sqlVector(embedding) })
    .where('id', '=', note.id)
    .where('text', '=', note.text)
    .execute();
};
