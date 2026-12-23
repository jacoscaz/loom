
import { ToolServer } from "@loom/lib-tools";
import { registerGet } from "./get.js";

export class TimeToolServer extends ToolServer {

  constructor() {
    super('time');
    registerGet(this);
  }

};
