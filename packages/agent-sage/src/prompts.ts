
import { type PromptProvider } from "@loom/lib-runner";

export const prompts: PromptProvider = {
  getSystemPrompt(opts) {
    let prompt = '';
    if (opts.session_type === 'interactive') {
      prompt = `You are concise and helpful.`;
    }
    return prompt;
  }
};
