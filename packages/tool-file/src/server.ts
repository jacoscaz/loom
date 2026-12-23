
import { ToolServerV2 } from "@loom/lib-tools";
import { registerRead } from "./read.js";
import { registerEdit } from "./edit.js";
import { registerWrite } from "./write.js";
import { registerSkills } from "./skills.js";


export class FileToolServer extends ToolServerV2 {

  constructor() {
    super('file');
    registerRead(this);
    registerEdit(this);
    registerWrite(this);
    registerSkills(this);
  }

};
