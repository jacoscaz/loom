
import { sql, Kysely } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {

  await db.schema.alterTable('sessions')
    .addColumn('channel_id', 'text', col => col)
    .addColumn('channel_active', 'boolean', col => col.notNull().defaultTo(false))
    .execute();

  await db.schema.createIndex('idx_sessions_by_channel')
    .on('sessions')
    .columns(['channel_id', 'channel_active'])
    .execute();

  await db.schema.createIndex('idx_sessions_by_channel_active_unique')
    .on('sessions')
    .columns(['channel_id', 'channel_active'])
    .where('channel_id', 'is not', null)
    .where('channel_active', '=', true)
    .unique()
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('sessions')
    .dropColumn('channel_id')
    .dropColumn('channel_active')
    .execute();
}
