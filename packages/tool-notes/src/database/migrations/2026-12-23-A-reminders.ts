
import { sql, type Kysely } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('notes')
    // Croner pattern: either an ISO 8601 datetime (fires once) or a cron
    // expression (fires on every match). NULL: no reminder.
    .addColumn('reminder', 'text')
    // Notified once for the first occurrence only: recurring reminders do
    // not repeat the same notification.
    .addColumn('reminded_at', 'timestamptz')
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('notes')
    .dropColumn('reminder')
    .dropColumn('reminded_at')
    .execute();
}
