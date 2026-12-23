
import { type AbstractCompletionModel } from "@loom/lib-models";
import { type Store } from "@loom/lib-proto";
import { type Logger } from 'pinetto';
import { type AgentRunner } from "../agent-runner.js";

import { registerSkills } from "./skills.js";
import { ToolServerV2 } from "@loom/lib-tools";
import { registerCompactTool } from "./compact.js";
import { registerRunSessionSyncTool } from "./run-sync.js";
import { registerRunSessionAsyncTool } from "./run-async.js";
import { registerListTool } from "./list.js";
import { registerSendTool } from "./send.js";


export interface SessionToolServerOpts {
  store: Store;
  logger: Logger;
  runner: AgentRunner;
  compaction_model?: AbstractCompletionModel;
}

export const initSessionToolServer = (opts: SessionToolServerOpts): ToolServerV2 => {
  const server = new ToolServerV2('session');
  registerRunSessionSyncTool(server, opts);
  registerRunSessionAsyncTool(server, opts);
  registerCompactTool(server, opts);
  registerListTool(server, opts);
  registerSendTool(server, opts);
  registerSkills(server);
  return server;
};
