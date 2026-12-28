
import { GetSystemPromptOpts, type PromptProvider } from "./provider.js";
import { default_prompts } from "./defaults.js";

export const buildSystemPrompt = async (providers: PromptProvider[], opts: GetSystemPromptOpts): Promise<string> => {
  providers = [default_prompts, ...providers];
  return providers.map((provider) => provider.getSystemPrompt(opts)).join('\n\n');
};
