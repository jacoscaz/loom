
import { registerExecSync } from "./exec-sync.js";
import { registerExecAsync } from "./exec-async.js";
import { registerSkills } from "./skills.js";
import { ToolServer } from "@loom/lib-proto";

export class ShellToolServer extends ToolServer {

  constructor() {
    super('shell');
    registerExecSync(this);
    registerExecAsync(this);
    registerSkills(this);
  }

};
