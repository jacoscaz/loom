
import { ToolServer } from "@loom/lib-proto";
import { registerGet } from "./get.js";

export class TimeToolServer extends ToolServer {

  constructor() {
    super('time');
    registerGet(this);
  }

};
