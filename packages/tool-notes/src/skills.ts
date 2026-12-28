
import { type ToolServer } from "@loom/lib-tools";

const TAKING_NOTES_NAME = 'taking notes';

const TAKING_NOTES_DESC = `Notes are your memory across sessions, not the user's scratchpad: write for your future self.

Search notes whenever a new topic comes up, and always before asking the user to repeat something or assuming you don't know.

Write a note when:
- a decision is made (what and why)
- you learn something non-obvious about the user, project or environment
- work is left unfinished or blocked
- something took real effort to figure out
- the user asks you to remember something

Skip ephemeral chatter. Prefer few, dense notes: search first, then update or append to an existing note rather than creating a duplicate.

A note can carry a reminder: an ISO 8601 datetime (e.g. "2026-12-31T09:00:00Z")
for a one-off, or a cron pattern (e.g. "0 9 * * 1" for Mondays at 9am) for a
recurring one, which notifies at every match until cleared. Notifications are
events on the channel "node:<note_id>" carrying the note's content.

Reminders fire in a background session that cannot see the current one. If a
user should be told, write in the note which channel to notify them on (e.g.
"notify: telegram:<chat_id>"), normally that of the current session.`;

export const registerSkills = (server: ToolServer) => {
  server.addSkill(TAKING_NOTES_NAME, TAKING_NOTES_DESC);
};
