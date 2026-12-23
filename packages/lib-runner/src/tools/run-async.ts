
import { type UserMessage, type DataBlock } from "@loom/lib-proto";
import { ToolServerV2 } from "@loom/lib-tools";
import { type SessionToolServerOpts } from "./server.js";
import { runSession } from "./helpers.js";
import { errToString } from "@loom/lib-utils";

const RUN_ASYNC_NAME = 'run_async';

const RUN_ASYNC_DESCRIPTION = `
Run a child session asynchronously. Results will be provided after completion.
`;

interface RunAsyncParams {
  prompt: string;
  max_steps?: number;
}

export const registerRunSessionAsyncTool = (server: ToolServerV2, server_opts: SessionToolServerOpts) => {
  server.addTool<RunAsyncParams>(RUN_ASYNC_NAME, RUN_ASYNC_DESCRIPTION, async (run_opts, { session_id }) => {
    const message: UserMessage = { role: 'user', blocks: [{ type: 'data', mime: 'text/plain', data: run_opts.prompt }] };
    runSession(server_opts, { type: 'background', message, ...run_opts })
      .catch((err): DataBlock[] => [{ type: 'data', mime: 'text/plain', data: `error: ${errToString(err)}` }])
      .then((blocks) => server.sendAsyncToolServerMessage({ role: 'tool_event', blocks, session_id }, { session_id }))
      .catch((err) => {
        server_opts.logger.error('session %s: failed to deliver async session results: %s', session_id, errToString(err));
      });
    return [{ type: 'data', mime: 'text/plain', data: 'async session started' }];
  });
};
