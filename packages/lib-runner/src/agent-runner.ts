#!/usr/bin/env node
/**
 * Example agent runner: an agent conversing over Telegram. Copy it to define another agent.
 *
 *   npm run build
 *   node --env-file-if-exists=.env agents/example.ts
 *
 * Secrets and deployment-specific values come from the environment (see
 * .env-example); everything else is plain code.
 */

import { resolve } from 'node:path';
import pinetto, { datetimeVoid, type Logger } from 'pinetto';
import { type AbstractCompletionModel } from '@loom/lib-models';
import { ToolServerV2 } from '@loom/lib-tools';
import { acquirePidFile, type PidFileAcquisition, releasePidFile } from './pid-file.js';
import { AgentMessage, DataBlock, ToolCallContext, SessionType, ToolDeclBlock, ToolSkillBlock, type AsyncMessageContext, type AsyncToolServerMessage, type Store } from "@loom/lib-proto";
import { SessionRunnerOpts, SessionRunner } from './session-runner.js';
import { initSessionToolServer } from './tools/server.js';
import { type PromptProvider } from './prompts/provider.js';
import { ToolProviderV2 } from '@loom/lib-tools';
import assert from 'node:assert';

export interface AgentRunnerOpts {
  name: string;
  prompts: PromptProvider;
  completion_model: AbstractCompletionModel;
  store: Store;
  log_level?: 'trace' | 'debug' | 'info' | 'warn' | 'error';
  pid_path?: string;
  config_path?: string;
  /**
   * How long stop() waits for turns in progress to reach a safe point, in
   * milliseconds. Default: 10 seconds.
   */
  stop_timeout?: number;
}



export class AgentRunner implements ToolProviderV2 {

  #name: string;
  #logger: Logger;
  #prompts: PromptProvider;
  #max_steps: number;
  #stopping?: Promise<void>;
  #stop_timeout: number;
  #pid_path: string;
  #pid_acq?: PidFileAcquisition;
  #store: Store;
  #completion_model: AbstractCompletionModel;


  /** Active channels keyed by channel ID */
  #active_channels: Map<string, { session_id: string; runner: SessionRunner; }>;

  #init_pending: Promise<void>;

  #tools: Map<string, { server: ToolServerV2, decl: ToolDeclBlock }> = new Map();
  #tool_skills: Map<string, { server: ToolServerV2, skill: ToolSkillBlock }> = new Map();
  #tool_servers: Map<string, { server: ToolServerV2 }> = new Map();


  constructor(opts: AgentRunnerOpts) {
    // Validate the agent name to ensure it is file-friendly and URL-friendly.
    if (!opts.name.match(/^[a-z0-9](?:[a-z0-9_-]*[a-z0-9])?$/i)) {
      throw new Error(`Invalid agent name "${name}": must be alphanumeric with optional underscores or hyphens in the middle.`);
    }
    this.#name = opts.name;
    this.#stop_timeout = opts.stop_timeout ?? 10_000;
    this.#logger = pinetto({
      level: opts.log_level ?? 'info',
      datetime: datetimeVoid,
      // writer: new ProcessWriter('stderr'),
    });

    this.#tools = new Map();
    this.#tool_skills = new Map();
    this.#tool_servers = new Map();

    this.#active_channels = new Map();
    this.#init_pending = Promise.resolve();

    this.#store = opts.store;
    this.#prompts = opts.prompts;
    this.#max_steps = 1000;
    this.#pid_path = resolve(process.cwd(), opts.pid_path ?? `loom-agent-${opts.name.toLowerCase()}.pid`);
    // this.#tools.onMessage = async (message) => {
    //   this.#logger.info('message on channel %s, session %s', message.channel_id, message.session_id);
    //   await this.receive(message);
    // };
    this.#completion_model = opts.completion_model;
    this.addToolServer(initSessionToolServer({
      store: this.#store,
      logger: this.#logger,
      runner: this,
    }));
  }


  // #onMessage = async (message: ServerPushMessage, client: ToolClient) => {
  //   return this.onMessage(message, client);
  // };

  #registerToolServer = async (server: ToolServerV2) => {
    server.__setReceiver(this);
    this.#tool_servers.set(server.name, { server });
    for (const tool of server.listTools()) {
      this.#registerTool(server, tool);
    }
    for (const skill of server.listSkills()) {
      this.#registerToolSkill(server, skill);
    }
  };

  #registerTool = (server: ToolServerV2, decl: ToolDeclBlock) => {
    const name = `${server.name}_${decl.name}`;
    this.#tools.set(name, { server, decl });
  }

  #registerToolSkill = (server: ToolServerV2, skill: ToolSkillBlock) => {
    const name = `${server.name}_${skill.name}`;
    this.#tool_skills.set(name, { server, skill });
  }

  async addToolServer(server: ToolServerV2) {
    await this.#registerToolServer(server);
  }

  async receiveToolServerPushMessage(message: AsyncToolServerMessage, context: AsyncMessageContext): Promise<void> {
    let runner: SessionRunner | undefined;
    if ('session_id' in context) {
      this.#logger.info('%s message for session %s', message.role, context.session_id);
      runner = Array.from(this.#active_channels.values())
        .find(({ session_id }) => session_id === context.session_id)?.runner;
      if (!runner) {
        this.#logger.warn('dropping %s message: session %s is not active', message.role, context.session_id);
        return;
      }
    } else {
      const { channel_id, tool_server, session_type, description } = context;
      this.#logger.info('%s message from %s on channel %s', message.role, tool_server, channel_id);
      runner = await this.initSession(channel_id, tool_server, session_type, description);
    }
    await runner.receiveMessage(message);
  }

  listTools(): ToolDeclBlock[] {
    const decls =  Array.from(this.#tools.entries())
      .map(([name, { decl }]) => ({ ...decl, name }));
    return decls;
  }

  listSkills(): ToolSkillBlock[] {
    const skills = Array.from(this.#tool_skills.entries())
      .map(([name, { skill }]) => skill);
    return skills;
  }

  async callTool(name: string, params: any, context: ToolCallContext): Promise<DataBlock[]> {
    if (!this.#tools.has(name)) {
      throw new Error(`tool ${name} not found`);
    }
    const { server, decl } = this.#tools.get(name)!;
    return server.callTool(decl.name, params, context);
  }


  async #initSession(channel_id: string, tool_server: string, session_type: SessionType, opts: Pick<SessionRunnerOpts, 'onAgentMessage' | 'onIdle'> & { description?: string }): Promise<SessionRunner> {
    let runner: SessionRunner | undefined;
    await (this.#init_pending = this.#init_pending.catch(() => {}).then(async () => {
      // The stored description is the source of truth: on a matching
      // session, `description` replaces it; the returned one is what the
      // session now has, whether just set or stored earlier.
      const { id: session_id, description: session_description } = await this.#store.upsertSession(tool_server, channel_id, session_type, undefined, opts.description);
      runner = this.#active_channels.get(channel_id)?.runner;
      if (runner) {
        assert(runner.session_type === session_type, 'session_type mismatch');
        assert(runner.channel_id === channel_id, 'channel_id mismatch');
        assert(runner.session_id === session_id, 'session_id mismatch');
        assert(runner.tool_server === tool_server, 'tool_server mismatch');
        runner.updateSessionDescription(session_description ?? undefined);
      } else {
        runner = new SessionRunner({
          session_id,
          channel_id,
          tool_server,
          session_type,
          session_description: session_description ?? undefined,
          name: this.#name,
          logger: this.#logger,
          store: this.#store,
          tools: this,
          prompts: this.#prompts,
          max_steps: this.#max_steps,
          completion_model: this.#completion_model,
          onIdle: opts.onIdle,
          onAgentMessage: opts.onAgentMessage,
        });
        this.#active_channels.set(channel_id, { session_id, runner });
      }
    }));
    return runner!;
  }

  /**
   * Runs a session for a single turn, started by the given message. Returns
   * the data blocks it produced, throws if the turn did not complete.
   */
  async initSingleTurnSession(channel_id: string, tool_server: string, type: SessionType, message: AsyncToolServerMessage): Promise<DataBlock[]> {
    const blocks: DataBlock[] = [];
    const onAgentMessage = async (message: AgentMessage) => {
      blocks.push(...message.blocks.filter(block => block.type === 'data'));
    };
    try {
      let onIdle = () => {};
      const idle = new Promise<void>((resolve) => { onIdle = resolve; });
      const runner = await this.#initSession(channel_id, tool_server, type, { onAgentMessage, onIdle });
      await runner.receiveMessage(message);
      await idle;
      if (runner.error) {
        throw runner.error;
      }
      return blocks;
    } finally {
      this.#active_channels.delete(channel_id);
    }
  }

  async initSession(channel_id: string, tool_server: string, type: SessionType, description?: string): Promise<SessionRunner> {
    const onIdle = () => {};
    const onAgentMessage = async (message: AgentMessage) => {
      await this.#tool_servers.get(tool_server)?.server.receiveAsyncAgentMessage(message, {
        tool_server,
        channel_id,
        session_type: type,
      });
    };
    // TODO clean up the runner after inactive for more than X time
    return await this.#initSession(channel_id, tool_server, type, { description, onAgentMessage, onIdle });
  }

  get name(): string {
    return this.#name;
  }

  get logger(): Logger {
    return this.#logger;
  }

  async init() {
    this.#pid_acq = acquirePidFile(this.#pid_path);
    if (!this.#pid_acq.acquired) {
      throw new Error(`failed to acquire pid file: ${this.#pid_acq?.conflict_pid ?? this.#pid_acq?.reclaimed?.pid}`)
    }
    if (this.#pid_acq.reclaimed) {
      this.#logger.info('reclaimed pid file %s: %s', this.#pid_acq.path, this.#pid_acq.reclaimed.reason);
    } else {
      this.#logger.info('acquired pid file %s', this.#pid_acq.path);
    }
    // Start tools
    await Promise.all(Array.from(this.#tool_servers.values()).map(({ server }) => server.start()));
    const resumed = await this.resume();
    if (resumed.length > 0) {
      this.#logger.info('resuming sessions with unprocessed messages: %s', resumed.join(', '));
    }
    this.#logger.info('agent runner initialized');
  }

  /**
   * Waits for turns in progress to reach a safe point, then stops the tool
   * servers. Turns that are cut short resume at the next boot. Once this
   * resolves the store can be closed.
   */
  stop(): Promise<void> {
    this.#stopping ??= this.#stop();
    return this.#stopping;
  }

  async #stop(): Promise<void> {
    this.#logger.warn('stopping...');
    try {
      // Before the tool servers, which running tool calls may depend on.
      // if (!await this.#sessions.stop(this.#stop_timeout)) {
      //   this.#logger.warn('some turns are still in progress after %dms, stopping anyway', this.#stop_timeout);
      // }
      await Promise.all(Array.from(this.#tool_servers.values()).map(({ server }) => server.stop()));
    } finally {
      releasePidFile(this.#pid_path);
    }
  }

  /**
   * Starts a turn for every interactive session with unprocessed messages,
   * e.g. messages stored right before a crash. Call once at boot.
   *
   * Child sessions are left alone: whoever was waiting for their results is
   * gone, and the parent is told that its tool call was interrupted.
   */
  async resume(): Promise<string[]> {
    const pending = await this.#store.getSessionsWithUnprocessedMessages('interactive');
    const resumed: string[] = [];
    const active = await this.#store.getActiveSessions('interactive');
    const known = new Map(active.map(session => [session.session_id, session]));
    for (const { session_id, channel_id, tool_server, session_type } of pending) {
      // The description lives in the store, hence surviving restarts: it is
      // read back and handed to the runner, which reuses it for the system
      // prompt of the resumed turn.
      const description = known.get(session_id)?.description ?? undefined;
      const runner = await this.initSession(channel_id, tool_server, session_type, description);
      await runner.resume();
      resumed.push(session_id);
    }
    return resumed;
  }

  // /** The conversation history of a session. */
  // async history(session: string): Promise<Message[]> {
  //   return await this.#store.getSessionMessages(session);
  // }

  /** Resolves once no session, child ones included, has a turn in progress. */
  // async idle(): Promise<void> {
    // await this.#sessions.idle();
  // }

}
