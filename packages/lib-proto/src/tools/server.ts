
import {
  is,
  ReceiveType,
  resolveReceiveType,
  toJsonSchema,
} from "@runtyped/type";

import {
  DataBlock,
  ToolDeclBlock,
  ToolSkillBlock,
} from "../blocks/index.js";

import {
  AgentMessage,
  ToolCallContext,
  AsyncToolServerMessage,
  AsyncMessageContext,
} from "../messages.js";

import { ToolProvider } from "./provider.js";

/**
 * Tool handlers receive validated params and the context of the message
 * that triggered the call (the session the call is made on behalf of and,
 * optionally, the channel it belongs to).
 */
export type ToolHandler<T> = (params: T, context: ToolCallContext) => DataBlock[] | Promise<DataBlock[]>;

interface ToolEntry<P> {
  decl: ToolDeclBlock;
  handler: ToolHandler<P>;
}

/**
 * An object that a tool server can pass asynchronous messages to. Implemented
 * by agent runners.
 */
export interface ToolServerPushMessageReceiver {
  receiveToolServerPushMessage(message: AsyncToolServerMessage, context: AsyncMessageContext): Promise<void>;
}

/**
 * Wraps the given tool call handler with parameter validation and error
 * handling.
 */
const wrapHandler = <P>(handler: ToolHandler<P>, params_type?: ReceiveType<P>): ToolHandler<P> => {
  params_type = resolveReceiveType(params_type);
  return async (params: any, context: ToolCallContext) => {
    if (is<P>(params, params_type)) {
      return handler(params, context);
    }
    return [{ type: 'data', mime: 'text/plain', data: `Invalid params: ${JSON.stringify(params)}` }];
  };
};

/**
 * Allows both registration and invocation of tools. This is the core interface
 * for agent I/O with the outside world. It is:
 *
 * - Used and/or extended by `@loom/tool-*` packages to define tool behavior
 * - Instantiated and passed to agent runners by `@loom/agent-*` packages to
 *   provide tool invocation capabilities to agents
 *
 * Functionally, this interface extends `ToolProvider` by adding tool
 * registration on top of listing and calling.
 */
export class ToolServer implements ToolProvider {

  #name: string;
  #tools: Map<string, ToolEntry<any>>;
  #skills: Map<string, ToolSkillBlock>;
  #receiver?: ToolServerPushMessageReceiver;

  constructor(name: string) {
    this.#name = name;
    this.#tools = new Map();
    this.#skills = new Map();
  }

  get name(): string {
    return this.#name;
  }

  start(): void | Promise<void> {
    return;
  }

  stop(): void | Promise<void> {
    return;
  }

  hasTool(name: string): boolean {
    return this.#tools.has(name);
  }

  addTool<P>(name: string, description: string, handler: ToolHandler<P>, params_type?: ReceiveType<P>) {
    params_type = resolveReceiveType(params_type);
    const params_schema = toJsonSchema<P>(params_type);
    const entry: ToolEntry<P> = {
      decl: {
        type: 'tool_decl',
        name,
        description,
        params_schema,
      },
      handler: wrapHandler(handler, params_type),
    };
    this.#tools.set(name, entry);
  }

  addSkill(name: string, description: string) {
    this.#skills.set(name, { type: 'tool_skill', name, description })
  }

  async callTool(name: string, params: any, context: ToolCallContext): Promise<DataBlock[]> {
    let response: DataBlock[];
    if (this.#tools.has(name)) {
      const { handler } = this.#tools.get(name)!;
      try {
        response = await handler(params, context);
      } catch (err) {
        response = [{
          type: 'data',
          mime: 'text/plain',
          data: `error: ${err}`,
        }];
      }
    } else {
      response = [{
        type: 'data',
        mime: 'text/plain',
        data: `tool not found`,
      }];
    }
    return response;
  }

  listTools(): ToolDeclBlock[] {
    return Array.from(this.#tools.values()).map(v => ({ ...v.decl }));
  }

  listSkills(): ToolSkillBlock[] {
    return Array.from(this.#skills.values());
  }

  async receiveAsyncAgentMessage(message: AgentMessage, context: AsyncMessageContext): Promise<void> {
    throw new Error('not implemented');
  }

  /**
   *
   * @internal
   */
  __setReceiver = (receiver: ToolServerPushMessageReceiver) => {
    this.#receiver = receiver;
  };

  async sendAsyncToolServerMessage(message: AsyncToolServerMessage, context: AsyncMessageContext): Promise<void> {
    if (!this.#receiver) {
      throw new Error('no receiver set');
    }
    await this.#receiver.receiveToolServerPushMessage(message, context);
  }

}
