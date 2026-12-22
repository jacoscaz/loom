
import { LocalToolServer } from "@loom/lib-tools";
import { registerExecSync } from "./exec-sync.js";
import { registerExecAsync } from "./exec-async.js";
import { registerSkills } from "./skills.js";

export class ShellToolServer extends LocalToolServer {

  constructor() {
    super('shell');
    registerExecSync(this);
    registerExecAsync(this);
    registerSkills(this);
  }

};
