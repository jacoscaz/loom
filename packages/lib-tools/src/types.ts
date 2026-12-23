
import {
  DataBlock,
  ToolDeclBlock,
  ToolCallContext,
  AsyncToolServerMessage,
  ToolSkillBlock
} from "@loom/lib-proto";

/**
 * Tool handlers receive validated params and the context of the message
 * that triggered the call (the session the call is made on behalf of and,
 * optionally, the channel it belongs to).
 */
export type ToolHandler<T> = (params: T, context: ToolCallContext) => DataBlock[] | Promise<DataBlock[]>;

// /**
//  * Used by tool consumers to make tool calls.
//  */
// export interface ToolServer {
//   name: string;
//   start(): void | Promise<void>;
//   stop(): void | Promise<void>;
//   addTool<P>(name: string, description: string, handler: ToolHandler<P>): void;
//   addSkill(name: string, description: string): void;
//   hasTool(name: string): boolean | Promise<boolean>;
//   callTool(name: string, params: any, context: MessageContext): DataBlock[] | Promise<DataBlock[]>;
//   listTools(): ToolDeclBlock[] | Promise<ToolDeclBlock[]>;
//   listSkills(): ToolSkillBlock[] | Promise<ToolSkillBlock[]>;
//   /**
//    * Pushes a message to the client. Responses to tool calls do NOT go
//    * through here (they are returned from callTool/handlers): only
//    * spontaneous pushes — tool events and forwarded user messages.
//    */
//   sendMessage(message: ServerPushMessage): void | Promise<void>;
// }

// export interface ToolClient {
//   name: string;
//   start(): void | Promise<void>;
//   stop(): void | Promise<void>;
//   hasTool(name: string): boolean;
//   callTool(name: string, params: any, context: MessageContext): Promise<DataBlock[]>;
//   listTools(): ToolDeclBlock[];
//   listSkills(): ToolSkillBlock[];
//   onMessage(message: ServerPushMessage, client: ToolClient): void | Promise<void>;
// }
