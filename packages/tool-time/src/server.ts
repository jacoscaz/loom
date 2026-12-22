
import { LocalToolServer } from "@loom/lib-tools";
import { registerGet } from "./get.js";

export class TimeToolServer extends LocalToolServer {

  constructor() {
    super('time');
    registerGet(this);
  }

};
