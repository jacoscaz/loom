
// import { DataBlock, Message, MessageContext, ServerPushMessage, ToolDeclBlock, ToolSkillBlock } from "@loom/lib-proto";
// import { ToolClient } from "../types.js";
// import { LocalToolServer } from "../local/server.js";
// import { LocalToolClient } from "../local/client.js";
// // import { ProcessToolClient } from "../process/client.js";
// import { wait } from "@loom/lib-utils";

// export class ToolServerManager {

//   #tools: Map<string, { client: ToolClient, decl: ToolDeclBlock }> = new Map();
//   #skills: Map<string, { client: ToolClient, skill: ToolSkillBlock }> = new Map();
//   #clients: Map<string, { client: ToolClient }> = new Map();

//   constructor() {
//     this.#tools = new Map();
//     this.#skills = new Map();
//     this.#clients = new Map();
//   }

//   #onMessage = async (message: ServerPushMessage, client: ToolClient) => {
//     return this.onMessage(message, client);
//   };

//   #registerServer = async (client: ToolClient) => {
//     client.onMessage = this.#onMessage;
//     this.#clients.set(client.name, { client });
//     for (const tool of client.listTools()) {
//       this.#registerTool(client, tool);
//     }
//     for (const skill of client.listSkills()) {
//       this.#registerSkill(client, skill);
//     }
//   };

//   #registerTool = (client: ToolClient, decl: ToolDeclBlock) => {
//     const name = `${client.name}_${decl.name}`;
//     this.#tools.set(name, { client, decl });
//   }

//   #registerSkill = (client: ToolClient, skill: ToolSkillBlock) => {
//     const name = `${client.name}_${skill.name}`;
//     this.#skills.set(name, { client, skill });
//   }

//   async addLocalServer(server: LocalToolServer) {
//     const client = new LocalToolClient(server);
//     await this.#registerServer(client);
//   }

//   // async addProcessServer(name: string, file: string, args: string[]) {
//   //   const client = new ProcessToolClient(name, file, args);
//   //   client.start();
//   //   await wait(1000);
//   //   await this.#registerServer(client);
//   // }

//   async start(): Promise<void> {
//     await Promise.all(Array.from(this.#clients.values()).map(p => p.client.start()));
//   }

//   async stop(): Promise<void> {
//     await Promise.all(Array.from(this.#clients.values()).map(p => p.client.stop()));
//   }

//   listTools(): ToolDeclBlock[] {
//     const decls =  Array.from(this.#tools.entries())
//       .map(([name, { decl }]) => ({ ...decl, name }));
//     return decls;
//   }

//   listSkills(): ToolSkillBlock[] {
//     const skills = Array.from(this.#skills.entries())
//       .map(([name, { skill }]) => skill);
//     return skills;
//   }

//   async callTool(name: string, params: any, context: MessageContext): Promise<DataBlock[]> {
//     if (!this.#tools.has(name)) {
//       throw new Error(`tool ${name} not found`);
//     }
//     const { client, decl } = this.#tools.get(name)!;
//     return client.callTool(decl.name, params, context);
//   }

//   /**
//    * Invoked for every message pushed by any registered tool server (tool
//    * events and forwarded user messages). Meant to be overridden by the
//    * host; the returned promise is awaited by the sending server, so
//    * resolving it acknowledges receipt.
//    */
//   onMessage = async (message: ServerPushMessage, client: ToolClient): Promise<void> => {

//   };

// }
