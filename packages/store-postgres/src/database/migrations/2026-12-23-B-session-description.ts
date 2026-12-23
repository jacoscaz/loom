
import { Kysely } from 'kysely';

/**
 * Describes who or what is on the other side of a session's channel, as told
 * by its tool server. Existing sessions get one with their next message.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('sessions')
    .addColumn('description', 'text')
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('sessions')
    .dropColumn('description')
    .execute();
}
