
import { type ToolEventMessage } from "@loom/lib-proto";
import { ToolServerV2 } from "@loom/lib-tools";
import { type SessionToolServerOpts } from "./server.js";

const SEND_NAME = 'send';

const SEND_DESCRIPTION = `
Sends a message to the interactive session of another channel, such as the chat
with a user. The agent running that session receives it as an event and decides
what to tell the user. One-way: replies are not sent back to this session.

- channel_id: the channel to send to, e.g. "telegram:<chat_id>"
- text: the message, self-contained as the other session cannot see this one
`;

interface SendParams {
  channel_id: string;
  text: string;
}

export const registerSendTool = (server: ToolServerV2, { store, runner }: SessionToolServerOpts) => {
  server.addTool<SendParams>(SEND_NAME, SEND_DESCRIPTION, async ({ channel_id, text }, { session_id }) => {
    // Only existing sessions: creating one for a mistyped channel would lose
    // the message. Sessions that predate tool_server have it set to ''.
    const target = await store.getActiveSessionForChannel(channel_id);
    if (!target || target.session_type !== 'interactive' || !target.tool_server) {
      throw new Error(`no interactive session on channel ${channel_id}`);
    }
    if (target.session_id === session_id) {
      throw new Error('cannot send to the current session: write your reply instead');
    }
    const message: ToolEventMessage = {
      role: 'tool_event',
      session_id: target.session_id,
      channel_id,
      blocks: [
        { type: 'data', mime: 'text/plain', data: `[from your session ${session_id}, not from the user]` },
        { type: 'data', mime: 'text/plain', data: text },
      ],
    };
    const { tool_server, session_type } = target;
    await runner.receiveToolServerPushMessage(message, { channel_id, tool_server, session_type });
    return [{ type: 'data', mime: 'text/plain', data: `message sent to channel ${channel_id}` }];
  });
};
