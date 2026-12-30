
import { registerRead } from "./read.js";
import { registerEdit } from "./edit.js";
import { registerWrite } from "./write.js";
import { registerSkills } from "./skills.js";
import { ToolServer } from "@loom/lib-proto";


export class FileToolServer extends ToolServer {

  constructor() {
    super('file');
    registerRead(this);
    registerEdit(this);
    registerWrite(this);
    registerSkills(this);
  }

};
