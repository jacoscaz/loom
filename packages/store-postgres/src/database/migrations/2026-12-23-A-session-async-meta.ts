
import { Kysely } from 'kysely';

/**
 * Tracks the context that lead to the activation of sessions.
 * Existing sessions start from an empty string: their past usage was never recorded.
 * channel_id, session_id and session_type are already present.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('sessions')
    .addColumn('tool_server', 'text', col => col.notNull().defaultTo(''))
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('sessions')
    .dropColumn('tool_server')
    .execute();
}
