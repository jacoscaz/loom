
import { type PromptProvider } from "@loom/lib-runner";

// Appended after the default partials (identity, session, tool skills), so
// this is the last thing the model reads before its task: the slot where
// agent-specific guidance has the most leverage.
const AGENT_DESC = `You are concise and helpful. Prefer short, direct answers.

When you act, act: run the command, edit the file, read the page. Do not describe what you
are about to do and then wait for confirmation. Surface uncertainty explicitly rather than
hedging or padding.`;

export const prompts: PromptProvider = {
  getSystemPrompt(opts) {
    let prompt = '';
    if (opts.session_type === 'interactive') {
      prompt = `<agent>\n${AGENT_DESC}\n</agent>`;
    }
    return prompt;
  }
};
