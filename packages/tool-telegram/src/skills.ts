
import { type LocalToolServer } from "@loom/lib-tools";

const MESSAGING_NAME = 'telegram messaging';

// Tools are exposed to the agent prefixed by the name of their server.
const messagingDesc = (server_name: string) => `Telegram messages start with a "[from telegram:<user_id>]" line identifying the sender. Users can only read what is sent to them via tools: to reply, ALWAYS call the ${server_name}_send_text tool, or one of the other ${server_name}_send_* tools for media. The chat_id is the numeric part of the "telegram:<chat_id>" channel. In private chats it equals the sender's user_id.`;

export const registerSkills = (server: LocalToolServer) => {
  server.addSkill(MESSAGING_NAME, messagingDesc(server.name));
};
