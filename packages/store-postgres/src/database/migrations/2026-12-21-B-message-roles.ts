
import { sql, Kysely } from 'kysely';

/**
 * Widens the message roles to the new lib-proto message model: tool
 * responses, declarations and events are now message-level roles
 * (role: 'tool_resp' | 'tool_decl' | 'tool_event'), no longer blocks
 * nested in user messages.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('messages')
    .dropConstraint('messages_role_check')
    .execute();

  await db.schema.alterTable('messages')
    .addCheckConstraint('messages_role_check', sql`role in ('user', 'agent', 'tool_resp', 'tool_decl', 'tool_event')`)
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('messages')
    .dropConstraint('messages_role_check')
    .execute();

  await db.schema.alterTable('messages')
    .addCheckConstraint('messages_role_check', sql`role in ('user', 'agent')`)
    .execute();
}
