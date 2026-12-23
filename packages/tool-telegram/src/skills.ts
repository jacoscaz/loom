
import { ToolServerV2 } from "@loom/lib-tools";

const MESSAGING_NAME = 'telegram messaging';

const MESSAGING_DESC = `Telegram messages start with a "[from telegram:<user_id>]" line identifying the sender. To reply, just write: your text output is sent to the chat as plain text. The chat_id is the numeric part of the "telegram:<chat_id>" channel. In private chats it equals the sender's user_id.`;

export const registerSkills = (server: ToolServerV2) => {
  server.addSkill(MESSAGING_NAME, MESSAGING_DESC);
};
