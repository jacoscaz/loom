
import { type DataBlock, type UserMessage, type AgentMessage, type SessionType } from "@loom/lib-proto";
import { ToolServerV2, ToolProviderV2 } from "@loom/lib-tools";
import { randomUUIDv7 } from "node:crypto";
import { type SessionToolServerOpts } from "./server.js";

export interface RunSessionOpts {
  type: SessionType;
  message: UserMessage;
  // tools?: ToolServerManager;
  max_steps?: number;
}

/**
 * Runs a child session to completion, returning the data blocks it produced.
 * Throws if the session could not complete its turn.
 */
export const runSession = async (server_opts: SessionToolServerOpts, run_opts: RunSessionOpts): Promise<DataBlock[]> => {
  const { runner } = server_opts;
  const { type, message } = run_opts;
  const blocks = await runner.initSingleTurnSession(`runner:${randomUUIDv7()}`, 'runner', type, message);
  return blocks;
};
