
import { ToolCallContext } from "../messages.js";
import { DataBlock, ToolDeclBlock, ToolSkillBlock } from "../blocks/index.js";

/**
 * Makes tools available to an agent runner for listing and calling.
 */
export interface ToolProvider {
  listTools(): ToolDeclBlock[];
  listSkills(): ToolSkillBlock[];
  callTool(name: string, params: any, context: Pick<ToolCallContext, 'session_id'>): Promise<DataBlock[]>;
}
