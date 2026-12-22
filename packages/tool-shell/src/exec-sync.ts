
import { LocalToolServer } from "@loom/lib-tools";
import { execHelper } from "./exec-wrapper.js";

const EXEC_SYNC_NAME = 'exec_sync';

const EXEC_SYNC_DESC = `
Executes a command in a shell and returns the process's exit code, stdout and
stderr. Exceedingly long outputs will be truncated and written to temp files.
Timeout MUST be specified in SECONDS. Results return directly as tool results
in a single roundtrip. Blocks the activation loop until completion.
`.trim();

interface ExecSyncParams {
  command: string;
  timeout?: number;
}

export const registerExecSync = (server: LocalToolServer) => {
  server.addTool<ExecSyncParams>(EXEC_SYNC_NAME, EXEC_SYNC_DESC, async ({ command, timeout = 10 }) => {
    const [blocks, pid] = await execHelper(command, { timeout: timeout * 1000 });
    return blocks;
  });
};
