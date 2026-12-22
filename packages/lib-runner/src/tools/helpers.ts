
import { type DataBlock, UserMessage, type AgentMessage, type SessionType } from "@loom/lib-proto";
import { ToolServerManager } from "@loom/lib-tools";
import { randomUUIDv7 } from "node:crypto";
import { errToString } from "@loom/lib-utils";
import { type SessionToolServerOpts } from "./server.js";

export interface RunSessionOpts {
  type: SessionType;
  message: UserMessage;
  tools?: ToolServerManager;
  max_steps?: number;
}

/**
 * Runs a child session to completion, returning the data blocks it produced.
 * Throws if the session could not complete its turn.
 */
export const runSession = async (server_opts: SessionToolServerOpts, run_opts: RunSessionOpts): Promise<DataBlock[]> => {
  const { sessions } = server_opts;
  const session = sessions.create({
    id: randomUUIDv7(),
    type: run_opts.type,
    max_steps: run_opts.max_steps ?? 100,
    ...(run_opts.tools ? { tools: run_opts.tools } : {}),
  });
  try {
    await session.init();
    await session.receive(run_opts.message);
    await session.idle();
    if (session.error) {
      throw new Error(`session ${session.id} failed: ${errToString(session.error)}`);
    }
  } finally {
    sessions.delete(session.id);
  }
  const history: AgentMessage[] = (await session.history()).filter(message => message.role === 'agent');
  const blocks: DataBlock[] = history.flatMap(message => message.blocks).filter(block => block.type === 'data');
  return blocks;
};
