
import { sql, type Kysely } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {

  // Extensions are database-wide but live in a single schema: pin it, so
  // that several notes schemas can share them (see getDB()).
  await sql`CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public`.execute(db);

  // Requires pg_textsearch in shared_preload_libraries.
  await sql`CREATE EXTENSION IF NOT EXISTS pg_textsearch WITH SCHEMA public`.execute(db);

  await db.schema.createTable('notes')
    .addColumn('id', 'bigserial', col => col.primaryKey())
    .addColumn('title', 'text', col => col.notNull())
    .addColumn('content', 'text', col => col.notNull())
    // What gets searched and embedded.
    .addColumn('text', 'text', col => col.notNull()
      .generatedAlwaysAs(sql`title || E'\\n\\n' || content`).stored())
    // NULL until computed. Typed at startup, see alignEmbeddingDimensions().
    .addColumn('embedding', sql`vector`)
    .addColumn('created_at', 'timestamptz', col => col.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', col => col.notNull().defaultTo(sql`now()`))
    .addColumn('deleted_at', 'timestamptz')
    .execute();

  await sql`
    CREATE INDEX notes_bm25_idx ON notes USING bm25(text) WITH (text_config = 'english')
  `.execute(db);

}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('notes').execute();
}
