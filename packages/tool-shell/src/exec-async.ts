
import { ToolServerV2 } from "@loom/lib-tools";
import { ToolEventMessage } from "@loom/lib-proto";
import { execHelper } from "./exec-wrapper.js";

const EXEC_ASYNC_NAME = 'exec_async';

const EXEC_ASYNC_DESC = `
Executes a command in a shell and returns the process's exit code, stdout and
stderr. Exceedingly long outputs will be truncated and written to temp files.
Timeout MUST be specified in SECONDS. Results are provided as an event when the
process terminates. Does not block the activation loop.
`.trim();

interface ExecAsyncParams {
  command: string;
  timeout?: number;
}

export const registerExecAsync = (server: ToolServerV2) => {
  server.addTool<ExecAsyncParams>(EXEC_ASYNC_NAME, EXEC_ASYNC_DESC, async ({ command, timeout = 10 }, { session_id }) => {
    setImmediate(() => {
      execHelper(command, { timeout: timeout * 1000 }).then(([blocks, pid]) => {
        const message: ToolEventMessage = {
          role: 'tool_event',
          session_id,
          // Identifies which background process the event belongs to.
          channel_id: `child_process:${pid}`,
          blocks,
        };
        server.sendAsyncToolServerMessage(message, { session_id });
      });
    });
    return [{ type: 'data', mime: 'text/plain', data: 'The command is currently running in the background. Results will be sent when complete.' }];
  });
};
