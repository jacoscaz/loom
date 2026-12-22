
import { SessionType, ToolSkillBlock } from "@loom/lib-proto";
import { PromptProvider, GetSystemPromptOpts } from "./provider.js";

// ============================================================================
//                                IDENTITY
// ============================================================================

const getIdentityPartial = (name: string) => `<identity>\nYour name is ${name}. You are an autonomous agent.\n</identity>`;

// ============================================================================
//                               SESSION INFO
// ============================================================================

const session_info: Record<SessionType, string> = {
  interactive: `This session is an interactive, multi-turn session. Your thinking and unmarked output is private to you and cannot be seen by anyone else. ALWAYS use tools to interact with the outside world, such as when replying to a user.`,
  background: `This session is a single-turn background session. This session runs for one turn only, and then ends. Your text output is returned as the result of this session.`,
  compaction: `This session is a single-turn compaction session. This session runs for one turn only, and then ends. Your text output is returned as the result of this session.`,
};

const getSessionPartial = (session_id: string, session_type: SessionType, channel_id?: string): string => {
  let out = `<session id="${session_id}" type="${session_type}"`;
  if (channel_id) {
    out += ` channel="${channel_id}"`;
  }
  out += `>`;
  out += '\n' + session_info[session_type];
  out += '\n</session>';
  return out;
};

// ============================================================================
//                               TOOL SKILLS
// ============================================================================

const should_include_tool_skills: Record<SessionType, boolean> = {
  interactive: true,
  background: true,
  compaction: false,
};

const getToolSkillsPartial = (skills: ToolSkillBlock[]) => {
  let out = '<tool_skills>';
  out += '\n' + skills
    .map(skill => `<tool_skill name="${skill.name.toUpperCase()}">\n${skill.description}\n</tool_skill>`)
    .join('\n');
  out += '\n</tool_skills>';
  return out;
};

// ============================================================================
//                           ... bring it together
// ============================================================================

export const default_prompts: PromptProvider = {
  getSystemPrompt(opts) {
    const { name, session_type, session_id, channel_id, tool_skills } = opts;
    let prompt = getIdentityPartial(name);
    prompt += '\n' + getSessionPartial(session_id, session_type, channel_id);
    if (should_include_tool_skills[session_type] && tool_skills && tool_skills.length > 0) {
      prompt += '\n' + getToolSkillsPartial(tool_skills);
    }
    return prompt;
  }
};
