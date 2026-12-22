
import { type AbstractCompletionModel } from "@loom/lib-models";
import { type Store } from "@loom/lib-proto";
import { type SessionRegistry } from "../registry.js";
import { type Logger } from 'pinetto';
import { registerSkills } from "./skills.js";
import { LocalToolServer } from "@loom/lib-tools";
import { registerCompactTool } from "./compact.js";
import { registerRunSessionSyncTool } from "./run-sync.js";
import { registerRunSessionAsyncTool } from "./run-async.js";

export interface SessionToolServerOpts {
  store: Store;
  logger: Logger;
  sessions: SessionRegistry;
  compaction_model?: AbstractCompletionModel;
}

export const initSessionToolServer = (opts: SessionToolServerOpts): LocalToolServer => {
  const server = new LocalToolServer('session');
  registerRunSessionSyncTool(server, opts);
  registerRunSessionAsyncTool(server, opts);
  registerCompactTool(server, opts);
  registerSkills(server);
  return server;
};
