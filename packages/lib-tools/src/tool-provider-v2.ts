
import { DataBlock, ToolCallContext, ToolDeclBlock, ToolSkillBlock } from "@loom/lib-proto";

export interface ToolProviderV2 {
  listTools(): ToolDeclBlock[];
  listSkills(): ToolSkillBlock[];
  callTool(name: string, params: any, context: Pick<ToolCallContext, 'session_id'>): Promise<DataBlock[]>;
}
