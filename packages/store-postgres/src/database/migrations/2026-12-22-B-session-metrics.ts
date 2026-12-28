
import { Kysely } from 'kysely';

/**
 * Tracks when sessions were last activated and how many tokens they use.
 * Existing sessions start from zero: their past usage was never recorded.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('sessions')
    .addColumn('activated_at', 'timestamptz')
    .addColumn('prompt_size', 'bigint', col => col.notNull().defaultTo(0))
    .addColumn('input_tokens_count', 'bigint', col => col.notNull().defaultTo(0))
    .addColumn('cached_tokens_count', 'bigint', col => col.notNull().defaultTo(0))
    .addColumn('output_tokens_count', 'bigint', col => col.notNull().defaultTo(0))
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('sessions')
    .dropColumn('activated_at')
    .dropColumn('prompt_size')
    .dropColumn('input_tokens_count')
    .dropColumn('cached_tokens_count')
    .dropColumn('output_tokens_count')
    .execute();
}
