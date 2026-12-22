
import { type LocalToolServer } from "@loom/lib-tools";

const TAKING_NOTES_NAME = 'taking notes';

const TAKING_NOTES_DESC = `Notes are your memory across sessions, not the user's scratchpad: write for your future self.

Search notes whenever a new topic comes up, and always before asking the user to repeat something or assuming you don't know.

Write a note when:
- a decision is made (what and why)
- you learn something non-obvious about the user, project or environment
- work is left unfinished or blocked
- something took real effort to figure out
- the user asks you to remember something

Skip ephemeral chatter. Prefer few, dense notes: search first, then update or append to an existing note rather than creating a duplicate.`;

export const registerSkills = (server: LocalToolServer) => {
  server.addSkill(TAKING_NOTES_NAME, TAKING_NOTES_DESC);
};
