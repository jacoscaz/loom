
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

const PERSISTENT_TERMINAL_NAME = 'persistent terminal';

const PERSISTENT_TERMINAL_DESC = `Commands normally run in a fresh shell that exits when they finish. When state has to survive between calls — a REPL, an interactive prompt, a half-finished setup — keep a detached tmux session alive instead. Check it is installed first (command -v tmux). Do not use screen: on macOS its send-keys and capture-pane equivalents silently do nothing, so output never arrives.

Start a named session once — new-session -d detaches, so it does not block:
- tmux new-session -d -s work 'bash --norc --noprofile'
- tmux ls to enumerate sessions, tmux kill-session -t work to tear one down (a session survives the death of the shell that started it)

Send a command with send-keys, which returns nothing, so end it with a sentinel and let the command write its own output to a file:
- tmux send-keys -t work 'make test > /tmp/work.out 2>&1; echo __DONE__ $? >> /tmp/work.log' Enter
- wait for the sentinel with shell_exec_async, never with a blocking poll: shell_exec_async 'until grep -q __DONE__ /tmp/work.log; do sleep 1; done' — the event arrives when it finishes
- read /tmp/work.out when the event lands
- fall back to the pane for interactive programs that never write a file: tmux capture-pane -p -t work, whose scrollback defaults to 2000 lines (bump it with tmux set-option -g history-limit 10000 before starting)

Keeping session state:
- cwd, env vars, jobs and interactive programs all persist because the shell never exits between calls
- keys are delivered as typed: send-text lands immediately while a command may still be running, so quote arguments and use a short sleep before the next send-keys when order matters; send Ctrl-C with tmux send-keys -t work C-c
- one session per workload; never read a captured pane verbatim if it contains a TUI (tuples of escapes), grep it for a marker instead`;

export const registerSkills = (server: LocalToolServer) => {
  server.addSkill(RUNNING_COMMANDS_NAME, RUNNING_COMMANDS_DESC);
  server.addSkill(PERSISTENT_TERMINAL_NAME, PERSISTENT_TERMINAL_DESC);
};
