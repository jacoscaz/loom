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
import { ToolServerManager } from '@loom/lib-tools';
import { acquirePidFile, type PidFileAcquisition, releasePidFile } from './pid-file.js';
import { type ServerPushMessage, type Store } from "@loom/lib-proto";
import { type Session } from './session.js';
import { SessionRegistry } from './registry.js';
import { randomUUIDv7 } from 'node:crypto';
import { initSessionToolServer } from './tools/server.js';
import { type PromptProvider } from './prompts/provider.js';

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

export class AgentRunner {

  #name: string;
  #tools: ToolServerManager;
  #logger: Logger;
  #stopping?: Promise<void>;
  #stop_timeout: number;
  #pid_path: string;
  #pid_acq?: PidFileAcquisition;
  #store: Store;
  #sessions: SessionRegistry;
  /** In-flight session resolutions, by channel ID. */
  #resolving: Map<string, Promise<string>> = new Map();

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
    this.#tools = new ToolServerManager();
    this.#store = opts.store;
    this.#sessions = new SessionRegistry({
      name: this.#name,
      store: this.#store,
      tools: this.#tools,
      logger: this.#logger,
      prompts: opts.prompts,
      max_steps: 1000,
      completion_model: opts.completion_model,
    });
    this.#pid_path = resolve(process.cwd(), opts.pid_path ?? `loom-agent-${opts.name.toLowerCase()}.pid`);
    this.#tools.onMessage = async (message) => {
      this.#logger.info('message on channel %s, session %s', message.channel_id, message.session_id);
      await this.receive(message);
    };
    this.#tools.addLocalServer(initSessionToolServer({
      store: this.#store,
      logger: this.#logger,
      sessions: this.#sessions,
    }));
  }

  get name(): string {
    return this.#name;
  }

  get tools(): ToolServerManager {
    return this.#tools;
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
    await this.#tools.start();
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
      if (!await this.#sessions.stop(this.#stop_timeout)) {
        this.#logger.warn('some turns are still in progress after %dms, stopping anyway', this.#stop_timeout);
      }
      await this.#tools.stop();
    } finally {
      releasePidFile(this.#pid_path);
    }
  }

  /**
   * Returns the ID of the channel's active session, creating one if needed.
   * Concurrent calls for the same channel share a single resolution, as they
   * would otherwise each create a session of their own.
   */
  #resolveChannelSession(channel_id: string): Promise<string> {
    let pending = this.#resolving.get(channel_id);
    if (!pending) {
      pending = (async () => {
        const active = await this.#store.getActiveSessionForChannel(channel_id);
        return active ?? await this.#store.ensureSession(randomUUIDv7(), channel_id);
      })().finally(() => {
        this.#resolving.delete(channel_id);
      });
      this.#resolving.set(channel_id, pending);
    }
    return pending;
  }

  /**
   * Returns the given session, loading it if needed, or undefined if it is a
   * child session that is already over.
   */
  async #ensureSession(id: string, { role, channel_id }: ServerPushMessage): Promise<Session | undefined> {
    const loaded = this.#sessions.get(id);
    // User messages must come from the channel their session is bound to,
    // which ensureSession() verifies. Tool events may come from channels of
    // their own (e.g. a background process started by the session).
    if (loaded && role !== 'user') {
      return loaded;
    }
    const type = await this.#store.getSessionType(id);
    if (!type || role === 'user') {
      await this.#store.ensureSession(id, channel_id);
    }
    // The session may have been loaded in the meantime.
    const current = this.#sessions.get(id);
    if (current) {
      return current;
    }
    if (type && type !== 'interactive') {
      return undefined;
    }
    return this.#sessions.create({ id, type: 'interactive' });
  }

  /**
   * Accepts a pushed message (a tool event or a forwarded user message)
   * for processing. Resolves once the message has been durably stored;
   * the turn it triggers runs in the background.
   */
  async receive(message: ServerPushMessage): Promise<void> {
    const { session_id, channel_id } = message;
    const id = session_id || (channel_id ? await this.#resolveChannelSession(channel_id) : randomUUIDv7());
    const session = await this.#ensureSession(id, message);
    if (session) {
      await session.receive(message);
      return;
    }
    // Child sessions run for a single turn and nobody would read the output
    // of another one, e.g. started by the results of an async tool.
    this.#logger.warn('session %s is over: storing %s without processing it', id, message.role);
    await this.#store.insertMessage(id, message);
  }

  /**
   * Starts a turn for every interactive session with unprocessed messages,
   * e.g. messages stored right before a crash. Call once at boot.
   *
   * Child sessions are left alone: whoever was waiting for their results is
   * gone, and the parent is told that its tool call was interrupted.
   */
  async resume(): Promise<string[]> {
    const session_ids = await this.#store.getIDsOfSessionsWithUnprocessedMessages('interactive');
    for (const session_id of session_ids) {
      // Already in the store, hence no init().
      const session = this.#sessions.get(session_id) ?? this.#sessions.create({ id: session_id, type: 'interactive' });
      await session.resume();
    }
    return session_ids;
  }

  // /** The conversation history of a session. */
  // async history(session: string): Promise<Message[]> {
  //   return await this.#store.getSessionMessages(session);
  // }

  /** Resolves once no session, child ones included, has a turn in progress. */
  async idle(): Promise<void> {
    await this.#sessions.idle();
  }

}
