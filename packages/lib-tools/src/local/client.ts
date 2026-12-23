
// import { DataBlock, Message, MessageContext, ServerPushMessage, ToolDeclBlock, ToolSkillBlock } from "@loom/lib-proto";
// import { LocalToolServer } from "./server.js";
// import { ToolClient } from "../types.js";

// /**
//  * Pass-through class to expose a LocalToolServer instance as a ToolClient
//  * implementation.
//  */
// export class LocalToolClient implements ToolClient {

//   #server: LocalToolServer;

//   constructor(server: LocalToolServer) {
//     this.#server = server;
//     server.__onMessage = (message: ServerPushMessage) => {
//       return this.onMessage(message, this);
//     };
//   }

//   get name() {
//     return this.#server.name;
//   }

//   start(): void | Promise<void> {
//     return this.#server.start();
//   }

//   stop(): void | Promise<void> {
//     return this.#server.stop();
//   }

//   hasTool(name: string): boolean {
//     return this.#server.hasTool(name);
//   }

//   listTools(): ToolDeclBlock[] {
//     return this.#server.listTools();
//   }

//   listSkills(): ToolSkillBlock[] {
//     return this.#server.listSkills();
//   }

//   async callTool(name: string, params: any, context: MessageContext): Promise<DataBlock[]> {
//     return this.#server.callTool(name, params, context);
//   }

//   onMessage = async (message: ServerPushMessage, client: LocalToolClient) => {

//   };



// }
