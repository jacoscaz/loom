
import { type Logger } from 'pinetto';
import { type DB, sql } from './client.js';

/**
 * Migrations are frozen history whereas the embedding model is
 * configuration: this reconciles the type of the embedding column with the
 * dimensionality of the configured model at every start.
 *
 * On mismatch all embeddings are dropped, to be recomputed in the
 * background by the embedder. Switching between models that share the same
 * dimensionality can't be detected and requires clearing the column
 * manually.
 */
export const alignEmbeddingDimensions = async (db: DB, dimensions: number, logger: Logger): Promise<void> => {
  // pgvector's atttypmod is the column's dimensionality, -1 if untyped.
  const { rows } = await sql<{ atttypmod: number }>`
    SELECT atttypmod FROM pg_attribute
    WHERE attrelid = 'notes'::regclass AND attname = 'embedding'
  `.execute(db);
  const current = rows[0]!.atttypmod;
  if (current === dimensions) {
    return;
  }
  await sql`
    ALTER TABLE notes ALTER COLUMN embedding TYPE vector(${sql.lit(dimensions)}) USING NULL
  `.execute(db);
  logger.info('embedding dimensions changed from %d to %d, notes will be re-embedded', current, dimensions);
};
