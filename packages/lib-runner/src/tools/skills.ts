
import { ToolServerV2 } from "@loom/lib-tools";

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

const REACHING_OUT_NAME = 'reaching out to users';

const REACHING_OUT_DESC = `What you write in a background session is not seen by any user. To tell a user something from there, e.g. when a reminder fires, use session_send with the channel of your chat with them: the session running that chat gets your message and passes it on.

Use the channel you were given, e.g. in the note of a reminder. Only if there is none, or if it no longer works, look for it with session_list. Never guess: if it is not clear who the message is for, do not send it.

When you receive such a message in an interactive session, it comes from yourself and not from the user: tell the user what they need to know in your own words.`;

export const registerSkills = (server: ToolServerV2) => {
  server.addSkill(DELEGATING_NAME, DELEGATING_DESC);
  server.addSkill(REACHING_OUT_NAME, REACHING_OUT_DESC);
};
