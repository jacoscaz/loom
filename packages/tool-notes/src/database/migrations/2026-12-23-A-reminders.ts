
import { sql, type Kysely } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('notes')
    // Croner pattern: either an ISO 8601 datetime (fires once) or a cron
    // expression (fires on every match). NULL: no reminder.
    .addColumn('reminder', 'text')
    // When the reminder last notified: recurring ones do at every match.
    .addColumn('reminded_at', 'timestamptz')
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('notes')
    .dropColumn('reminder')
    .dropColumn('reminded_at')
    .execute();
}
