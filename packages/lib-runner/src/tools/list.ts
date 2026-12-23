
import { ToolServerV2 } from "@loom/lib-tools";
import { type SessionToolServerOpts } from "./server.js";

const LIST_NAME = 'list';

const LIST_DESCRIPTION = `
Lists the channels that session_send can send to, most recently active first,
with a description of who or what is on the other side.
`;

export const registerListTool = (server: ToolServerV2, { store }: SessionToolServerOpts) => {
  server.addTool<{}>(LIST_NAME, LIST_DESCRIPTION, async (_params, { session_id }) => {
    const sessions = await store.getActiveSessions('interactive');
    const lines = sessions
      // The same sessions that session_send accepts.
      .filter(session => session.tool_server && session.session_id !== session_id)
      // Descriptions may hold names chosen by users: JSON keeps each on its line.
      .map(({ channel_id, description, activated_at }) => JSON.stringify({ channel_id, description, last_active: activated_at }));
    return [{ type: 'data', mime: 'text/plain', data: lines.join('\n') || 'no channels to send to' }];
  });
};
