
import { ToolServerV2 } from "@loom/lib-tools";
import { registerGet } from "./get.js";

export class TimeToolServer extends ToolServerV2 {

  constructor() {
    super('time');
    registerGet(this);
  }

};
