
import { ToolSkillBlock, type SessionType } from "@loom/lib-proto";

export interface GetSystemPromptOpts {
  /** Name of the agent */
  name: string;
  /** Type of the session */
  session_type: SessionType;
  /** ID of the session */
  session_id: string;
  /** Description of the session */
  session_description?: string;
  /** ID of the channel */
  channel_id?: string;
  /** List of tool skills */
  tool_skills?: ToolSkillBlock[];
}

export interface PromptProvider {
  getSystemPrompt(opts: GetSystemPromptOpts): string;
}
