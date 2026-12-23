// import { is, ReceiveType, resolveReceiveType, toJsonSchema } from "@runtyped/type";
// import { AgentMessage, DataBlock, Message, MessageContext, ServerPushMessage, ToolCallBlock, ToolDeclBlock, ToolDeclMessage, ToolRespBlock, ToolRespMessage, ToolSkillBlock } from "@loom/lib-proto";
// import pinetto, { ProcessWriter, type Logger } from "pinetto";
// import { encodeMessage, readMessages } from "../framing/framing.js";
// import { LocalToolServer } from "../local/server.js";
// import { ToolHandler, ToolServer } from "../types.js";

// let singleton: ProcessToolServer | undefined;

// export class ProcessToolServer implements ToolServer {

//   #server: LocalToolServer;

//   logger: Logger;

//   constructor(name: string) {
//     if (singleton) {
//       throw new Error('ProcessIO is a singleton');
//     }
//     singleton = this;
//     this.#server = new LocalToolServer(name);
//     readMessages(process.stdin, this.#onStdinMessage);
//     this.logger = pinetto({
//       prefix: `process:${name}`,
//       writer: new ProcessWriter('stderr'),
//     });
//   }

//   get name(): string {
//     return this.#server.name;
//   }

//   hasTool(name: string): boolean {
//     return this.#server.hasTool(name);
//   }

//   addTool<T>(name: string, description: string, handler: ToolHandler<T>, __type_T?: ReceiveType<T>) {
//     __type_T = resolveReceiveType(__type_T);
//     this.#server.addTool<T>(name, description, handler, __type_T);
//     // Announce the new tool so that the client can update its declarations.
//     // Registry updates are protocol-internal: not a `sendMessage()` push.
//     this.#writeMessage({
//       role: 'tool_decl',
//       blocks: [this.#server.listTools().find(d => d.name === name)!],
//     });
//   }

//   addSkill(name: string, description: string): void {
//     this.#server.addSkill(name, description);
//     // Announce the new tool so that the client can update its declarations.
//     // Registry updates are protocol-internal: not a `sendMessage()` push.
//     const skill = this.#server.listSkills().find(d => d.name === name);
//     if (!skill) {
//       throw new Error(`skill ${name} not found`);
//     }
//     this.#writeMessage({
//       role: 'tool_skill',
//       blocks: [skill],
//     });
//   }

//   listTools(): ToolDeclBlock[] {
//     return this.#server.listTools();
//   }

//   listSkills(): ToolSkillBlock[] {
//     return this.#server.listSkills();
//   }

//   callTool(name: string, params: any, context: MessageContext): DataBlock[] | Promise<DataBlock[]> {
//     return this.#server.callTool(name, params, context);
//   }

//   /**
//    * Tool calls arrive as AgentMessages (one tool_call per block); every
//    * call is answered by one ToolRespMessage addressed back to the session
//    * the call was made on behalf of.
//    */
//   #onStdinMessage = async (message: Message): Promise<void> => {
//     if (message.role !== 'agent') {
//       return;
//     }
//     const responses: ToolRespBlock[] = [];
//     for (const block of message.blocks) {
//       if (block.type !== 'tool_call') {
//         continue;
//       }
//       responses.push(await this.#onToolCallBlock(block, { session_id: message.session_id, channel_id: message.channel_id }));
//     }
//     if (responses.length === 0) {
//       return;
//     }
//     this.#writeMessage({
//       role: 'tool_resp',
//       session_id: message.session_id,
//       ...(message.channel_id !== undefined ? { channel_id: message.channel_id } : {}),
//       blocks: responses,
//     } satisfies ToolRespMessage);
//   };

//   #onToolCallBlock = async (block: ToolCallBlock, context: MessageContext): Promise<ToolRespBlock> => {
//     const { tool, params } = block;
//     const response: DataBlock[] = await Promise.resolve(this.callTool(tool, params, context)).catch((err) => {
//       return [{
//         type: 'data',
//         mime: 'text/plain',
//         data: `error: ${err}`,
//       }];
//     });
//     return { type: 'tool_resp', call_id: block.call_id, response };
//   };

//   /**
//    * Pushes a user or tool_event message to the client. Responses to tool
//    * calls and registry updates travel over the same channel but are NOT
//    * pushes: see `#writeMessage`.
//    */
//   async sendMessage(message: ServerPushMessage): Promise<void> {
//     this.#writeMessage(message);
//   }

//   #writeMessage(message: Message): void {
//     process.stdout.write(encodeMessage(message));
//   }

//   start(): void | Promise<void> {
//     // TODO
//   }

//   stop(): void | Promise<void> {
//     // TODO
//   }



// }
