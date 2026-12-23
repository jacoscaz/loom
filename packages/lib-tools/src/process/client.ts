
// import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
// import { ToolCallBlock, ToolDeclBlock, DataBlock, Message, MessageContext, ServerPushMessage, ToolDeclMessage, ToolRespMessage, ToolSkillBlock, ToolSkillMessage } from "@loom/lib-proto";
// import { nonSafeRandom, Deferred } from "@loom/lib-utils";
// import { encodeMessage, readMessages } from "../framing/framing.js";
// import { ToolClient } from "../types.js";


// // export interface ProcessToolServerOpts extends ToolServerOpts<ProcessToolServer> {
//   // absolute path to the program to run
//   // name: string;
//   // file: string;
//   // args: string[];
//   // onProcessExit: (code: number | null, signal: string | null, server: ProcessToolServer) => void;
//   // onToolDecl: (block: ToolDeclBlock, server: ProcessToolServer) => void | Promise<void>;
//   // onEnvelope: (envelope: EnvelopeBlock, server: ProcessToolServer) => void | Promise<void>;
// // }

// export class ProcessToolClient implements ToolClient {

//   #name: string;
//   #file: string;
//   #args: string[];

//   #child?: ChildProcessWithoutNullStreams;
//   #detachStdout?: () => void;
//   #tool_calls: Map<string, { block: ToolCallBlock, deferred: Deferred<DataBlock[]> }>;
//   #tool_decls: Map<string, ToolDeclBlock>;
//   #tool_skills: Map<string, ToolSkillBlock>;
//   #stopped: boolean;
//   #restart_timer?: NodeJS.Timeout;

//   constructor(name: string, file: string, args: string[]) {
//     this.#name = name;
//     this.#file = file;
//     this.#args = args;

//     this.#tool_calls = new Map();
//     this.#tool_decls = new Map();
//     this.#tool_skills = new Map();
//     this.#stopped = true;
//   }

//   get name(): string {
//     return this.#name;
//   }

//   get running(): boolean {
//     if (!this.#child) {
//       return false;
//     }
//     if (this.#child.exitCode !== null) {
//       return false;
//     }
//     if (this.#child.signalCode !== null) {
//       return false;
//     }
//     return true;
//   }

//   #start = () => {
//     if (this.running) {
//       return;
//     }
//     this.#child = spawn(this.#file, this.#args, {
//       stdio: ['pipe', 'pipe', 'pipe'],
//     });
//     this.#child.on('exit', this.#onExit);
//     this.#detachStdout = readMessages(this.#child.stdout, this.#onStdoutMessage);
//     this.#child.stderr.on('data', this.#onStderrData);
//   };

//   #onExit = (code: number | null, signal: string | null) => {
//     this.#child?.removeListener('exit', this.#onExit);
//     this.#detachStdout?.();
//     this.#detachStdout = undefined;
//     this.#child?.stderr.removeListener('data', this.#onStderrData);
//     this.#child = undefined;
//     const tool_calls = Array.from(this.#tool_calls.values());
//     this.#tool_calls.clear();
//     tool_calls.forEach(({ block, deferred }) => {
//       deferred.reject(new Error('process exited'));
//     });
//     if (!this.#stopped) {
//       this.#restart_timer = setTimeout(this.#start, 5_000);
//     }
//   };

//   start() {
//     this.#stopped = false;
//     this.#start();
//   }

//   /**
//    * Kills the child process (if running) and disables automatic restarts.
//    * Resolves once the child has exited.
//    */
//   async stop(): Promise<void> {
//     this.#stopped = true;
//     clearTimeout(this.#restart_timer);
//     const child = this.#child;
//     if (!child || !this.running) {
//       return;
//     }
//     await new Promise<void>((resolve) => {
//       child.once('exit', () => resolve());
//       child.kill();
//     });
//   }


//   #onStderrData = (data: Buffer) => {
//     process.stderr.write(data);
//   };

//   /**
//    * The child process speaks Messages over stdio: AgentMessages carry
//    * tool calls in, ToolRespMessages answer them, ToolDeclMessages update
//    * the tool registry and every other Message (e.g. ToolEventMessage) is
//    * forwarded to the host.
//    */
//   #onStdoutMessage = async (message: Message) => {
//     switch (message.role) {
//       case 'tool_decl':
//         return this.#onToolDeclMessage(message);
//       case 'tool_resp':
//         return this.#onToolRespMessage(message);
//       case 'tool_skill':
//         return this.#onToolSkillMessage(message);
//       case 'user':
//       case 'tool_event':
//         return this.onMessage(message, this);
//       default:
//         console.log('processes should not send messages of role', (message as Message).role);
//     }
//   };

//   #onToolDeclMessage = async (message: ToolDeclMessage) => {
//     for (const decl of message.blocks) {
//       this.#tool_decls.set(decl.name, decl);
//     }
//   };

//   #onToolSkillMessage = async (message: ToolSkillMessage) => {
//     for (const skill of message.blocks) {
//       this.#tool_skills.set(skill.name, skill);
//     }
//   };

//   #onToolRespMessage = async (message: ToolRespMessage) => {
//     for (const block of message.blocks) {
//       const entry = this.#tool_calls.get(block.call_id);
//       if (!entry) continue;
//       entry.deferred.resolve(block.response);
//     }
//   };

//   hasTool(name: string): boolean {
//     return this.#tool_decls.has(name);
//   }

//   listTools(): ToolDeclBlock[] {
//     return Array.from(this.#tool_decls.values());
//   }

//   listSkills(): ToolSkillBlock[] {
//     return Array.from(this.#tool_skills.values());
//   }

//   async callTool(tool: string, params: any, context: MessageContext): Promise<DataBlock[]> {
//     if (!this.#child || !this.running) {
//       throw new Error('Process is not running');
//     }
//     const call_id = nonSafeRandom(8);
//     const call: ToolCallBlock = {
//       type: 'tool_call',
//       call_id,
//       tool,
//       params,
//     };
//     const call_message: Message = {
//       role: 'agent',
//       session_id: context.session_id,
//       ...(context.channel_id !== undefined ? { channel_id: context.channel_id } : {}),
//       blocks: [call],
//     };
//     const deferred = new Deferred<DataBlock[]>();
//     // The derived promise must be handled, otherwise rejections surface as
//     // unhandled even when the caller awaits `deferred.promise`.
//     deferred.promise.finally(() => {
//       this.#tool_calls.delete(call_id);
//     }).catch(() => { });
//     this.#tool_calls.set(call_id, { block: call, deferred });
//     this.#child.stdin.write(encodeMessage(call_message));
//     return deferred.promise;
//   };

//   onMessage = async (message: ServerPushMessage, client: ToolClient) => {

//   };

// }
