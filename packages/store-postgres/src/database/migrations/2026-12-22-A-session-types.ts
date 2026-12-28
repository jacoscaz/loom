
import { sql, Kysely } from 'kysely';

/**
 * Records what kind of session each one is, so that only interactive ones
 * are resumed at boot. Existing sessions are assumed to be interactive.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('sessions')
    .addColumn('type', 'text', col => col
      .notNull()
      .defaultTo('interactive')
      .check(sql`type in ('interactive', 'background', 'compaction')`))
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('sessions')
    .dropColumn('type')
    .execute();
}
