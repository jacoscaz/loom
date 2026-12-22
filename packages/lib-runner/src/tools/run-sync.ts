
import { type UserMessage } from "@loom/lib-proto";
import { type LocalToolServer } from "@loom/lib-tools";
import { type SessionToolServerOpts } from "./server.js";
import { runSession } from "./helpers.js";

const RUN_SYNC_NAME = 'run_sync';

const RUN_SYNC_DESCRIPTION = `
Run a child session synchronously. Blocks the activation loop until completion.
`;

interface RunSyncParams {
  prompt: string;
  max_steps?: number;
}

export const registerRunSessionSyncTool= (server: LocalToolServer, server_opts: SessionToolServerOpts) => {
  server.addTool<RunSyncParams>(RUN_SYNC_NAME, RUN_SYNC_DESCRIPTION, async (run_opts) => {
    const message: UserMessage = { role: 'user', blocks: [{ type: 'data', mime: 'text/plain', data: run_opts.prompt }] };
    const blocks = await runSession(server_opts, { type: 'background', message, ...run_opts });
    return blocks;
  });
};
