
import { type LocalToolServer } from "@loom/lib-tools";

const RUNNING_COMMANDS_NAME = 'running commands';

const RUNNING_COMMANDS_DESC = `Default to shell_exec_sync, which returns the result in a single step. Use shell_exec_async for commands that take longer than a minute or so, or when you should stay responsive while they run. In background sessions ALWAYS use shell_exec_sync: the session would end before receiving async results.

When running commands:
- set a timeout that fits the command: both tools kill it after 10 seconds by default
- every command starts in a new shell: chain steps that share a directory or variables with &&
- commands cannot be interacted with: use flags such as --yes to skip prompts

Keep output small, as all of it enters your context:
- combine related commands into a single call
- filter with grep, head, tail or jq
- redirect verbose output to a file, then search it (e.g. npm test > /tmp/test.log 2>&1; tail -n 30 /tmp/test.log). Commands that output more than 1MB directly are killed.`;

export const registerSkills = (server: LocalToolServer) => {
  server.addSkill(RUNNING_COMMANDS_NAME, RUNNING_COMMANDS_DESC);
};
