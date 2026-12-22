
import { type LocalToolServer } from "@loom/lib-tools";

const DELEGATING_NAME = 'delegating to child sessions';

const DELEGATING_DESC = `A child session works on a task in a context of its own. Only the text it writes comes back to you: the steps it takes do not fill up your context.

Delegate a task when:
- it takes many steps or a lot of reading, but only the outcome matters (e.g. research, searching many files, going through long logs)
- it is one of several independent tasks that can run in parallel
- it benefits from a fresh pair of eyes, such as reviewing your own work

Do it yourself when it only takes a few tool calls, when it depends on details of this conversation that are hard to summarize, or when you will need the intermediate results.

Child sessions have the same tools as you but cannot see this conversation or ask you questions. Write self-contained prompts: the goal, any relevant facts and paths, the constraints and what to report back. Ask for a concise report without running commentary, as all the text they write is returned. Never have parallel sessions change the same files.

Use session_run_sync when you cannot proceed without the result. Use session_run_async to run tasks in parallel or to stay responsive: results arrive later as events. In background sessions ALWAYS use session_run_sync, as the session would end before receiving async results, and only delegate parts of your task, never all of it.

Raise max_steps (default: 100) for long tasks: a session that runs out of steps fails without returning its work.`;

export const registerSkills = (server: LocalToolServer) => {
  server.addSkill(DELEGATING_NAME, DELEGATING_DESC);
};
