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

import { type Logger } from 'pinetto';
import { type AbstractCompletionModel } from '@loom/lib-models';
import { type ToolServerManager } from '@loom/lib-tools';

import {
  type DataBlock,
  type Message,
  type MessageContext,
  type ServerPushMessage,
  type SessionType,
  type ToolCallBlock,
  type ToolRespBlock,
  type Store,
  type ActivationOutput,
  type ActivationResult,
} from "@loom/lib-proto";
import { type PromptProvider } from './prompts/provider.js';
import { buildSystemPrompt } from './prompts/builders.js';
import { getPressureMessage } from './pressure.js';

import { errToString } from '@loom/lib-utils';

export interface SessionOpts {
  id: string;
  name: string;
  type: SessionType;
  store: Store;
  tools: ToolServerManager;
  logger: Logger;
  prompts: PromptProvider;
  max_steps: number;
  completion_model: AbstractCompletionModel;
}

/**
 * Stored as the response to every tool call before running it. It is what the
 * agent sees if the process dies before the actual response is recorded.
 */
const INTERRUPTED = 'error: interrupted before the result was recorded. The call may or may not have taken effect: check before making it again.';

const NOT_EXECUTED = 'error: not executed, as the agent was shutting down. Make the call again if it is still needed.';

const respond = (call: ToolCallBlock, data: string): ToolRespBlock => {
  return { type: 'tool_resp', call_id: call.call_id, response: [{ type: 'data', mime: 'text/plain', data }] };
};

export class Session {

  #id: string;
  #name: string;
  #type: SessionType;
  #dirty: boolean;
  #store: Store;
  #tools: ToolServerManager;
  #logger: Logger;
  #prompts: PromptProvider;
  #running: Promise<void> | null;
  #stopping: boolean;
  #error: Error | null;
  #max_steps: number;
  /** Channel the session is bound to, read from the store on every turn. */
  #channel_id?: string;
  #completion_model: AbstractCompletionModel;

  constructor(opts: SessionOpts) {
    this.#id = opts.id;
    this.#name = opts.name;
    this.#type = opts.type;
    this.#store = opts.store;
    this.#tools = opts.tools;
    this.#dirty = false;
    this.#logger = opts.logger;
    this.#prompts = opts.prompts;
    this.#running = null;
    this.#stopping = false;
    this.#error = null;
    this.#max_steps = opts.max_steps;
    this.#completion_model = opts.completion_model;
  }

  get id(): string {
    return this.#id;
  }

  /**
   * Creates the session in the store, bound to the given channel, if it does
   * not exist yet. Throws if it does but is bound to a different channel.
   */
  async init(channel_id?: string | null): Promise<void> {
    await this.#store.ensureSession(this.#id, channel_id, this.#type);
  }


  /**
   * Accepts a pushed message (a tool event or a forwarded user message)
   * for processing. Resolves once the message has been durably stored;
   * the turn it triggers runs in the background.
   */
  async receive(message: ServerPushMessage): Promise<void> {
    if (message.session_id && message.session_id !== this.#id) {
      throw new Error(`session_id mismatch: expected ${this.#id}, got ${message.session_id}`);
    }
    await this.#store.insertMessage(this.#id, message);
    this.#kick();
  }

  /**
   * Starts a turn for every session with unprocessed messages, e.g.
   * messages stored right before a crash. Call once at boot.
   */
  async resume(): Promise<boolean> {
    const sessions = await this.#store.getIDsOfSessionsWithUnprocessedMessages();
    if (sessions.includes(this.#id)) {
      this.#kick();
      return true;
    }
    return false;
  }

  /** The conversation history of a session. */
  async history(): Promise<Message[]> {
    return await this.#store.getSessionMessages(this.#id);
  }

  /** Whether a turn is in progress. */
  get running(): boolean {
    return this.#running !== null;
  }

  /**
   * Why the latest turn ended before completing, if it did. Turns run in the
   * background and never reject: check this after idle().
   */
  get error(): Error | null {
    return this.#error;
  }

  /** Resolves once the session has no turn in progress. */
  async idle(): Promise<void> {
    // A turn may be immediately followed by another: see #kick().
    while (this.#running) {
      await this.#running;
    }
  }

  /**
   * Ends the turn in progress, if any, at the first safe point: once the
   * current query completes or the running tool returns. Messages received
   * from now on are stored but do not start a turn. See idle().
   */
  stop() {
    this.#stopping = true;
  }

  #kick() {
    if (this.#stopping) {
      this.#error = new Error('session stopped');
      return;
    }
    if (this.#running) {
      this.#dirty = true;
      return;
    }
    this.#dirty = false;
    // `running` must be set before #run() starts executing: a synchronous
    // #kick() from within the turn would otherwise start a second one.
    this.#running = Promise.resolve().then(() => this.#run()).finally(() => {
      this.#running = null;
      if (this.#dirty) {
        this.#kick();
      }
    });
  }

  async #run(): Promise<void> {
    this.#error = null;
    try {
      this.#channel_id = await this.#store.getSessionChannel(this.#id);
    } catch (err) {
      this.#logger.error('session %s: failed to read channel: %s', this.#id, errToString(err));
      this.#error = err instanceof Error ? err : new Error(errToString(err));
      return;
    }
    for (let step = 1; step <= this.#max_steps; step += 1) {
      if (this.#stopping) {
        await this.#failIfPending('session stopped');
        return;
      }
      let more: boolean;
      try {
        let calls: ToolCallBlock[] = [];
        more = await this.#store.getMessagesForActivation(this.#id, async (history) => {
          const activation = await this.#activate(history);
          calls = activation.calls;
          return activation.result;
        });
        // Only once the calls are stored: tools have side effects, and must
        // not run again should anything fail from here on.
        await this.#runTools(calls);
      } catch (err) {
        // Unprocessed messages stay unprocessed: the next message (or the
        // next boot) retries.
        this.#logger.error('session %s: activation failed: %s', this.#id, errToString(err));
        this.#error = err instanceof Error ? err : new Error(errToString(err));
        return;
      }
      if (!more) {
        return;
      }
    }
    this.#logger.warn('session %s: turn stopped after %d steps', this.#id, this.#max_steps);
    // The last allowed step may well have been the one completing the turn.
    await this.#failIfPending(`turn stopped after ${this.#max_steps} steps`);
  }

  /** Records that the turn ended early, unless there was nothing left to do. */
  async #failIfPending(reason: string): Promise<void> {
    try {
      const pending = await this.#store.getIDsOfSessionsWithUnprocessedMessages();
      if (pending.includes(this.#id)) {
        this.#error = new Error(reason);
      }
    } catch (err) {
      this.#error = err instanceof Error ? err : new Error(errToString(err));
    }
  }

  async #activate(history: Message[]): Promise<{ result: ActivationResult, calls: ToolCallBlock[] }> {
    // As of the previous activation: this one is recorded upon completion.
    const metrics = await this.#store.getSessionMetrics(this.#id);
    const system_prompt = await buildSystemPrompt([this.#prompts], {
      name: this.#name,
      session_id: this.#id,
      channel_id: this.#channel_id,
      session_type: this.#type,
      tool_skills: this.#tools.listSkills(),
    });

    const result = await this.#completion_model.query({
      tools: this.#tools.listTools(),
      messages: history,
      system_prompt,
      session_id: this.#id,
    });
    const { input_size, cached_size, output_size } = result;
    this.#logger.info('session %s: %d input tokens (%d cached), %d output tokens', this.#id, input_size, cached_size, output_size);
    const output: ActivationOutput[] = result.messages.map(message => ({ message, processed: true }));
    const calls = result.messages.flatMap(m => m.blocks).filter(b => b.type === 'tool_call');
    if (calls.length > 0) {
      // Every tool call must be answered, otherwise providers reject the
      // history on the next query. See #runTools() for the actual responses.
      const responses = calls.map(call => respond(call, INTERRUPTED));
      output.push({ message: { role: 'tool_resp', session_id: this.#id, blocks: responses }, processed: false });
    }
    // Compaction sessions cannot be compacted themselves, while sessions that
    // were just compacted are smaller than input_size suggests.
    const pressure = this.#type !== 'compaction'
      && !calls.some(call => call.tool === 'session_compact')
      && getPressureMessage(metrics?.prompt_size ?? 0, input_size, this.#completion_model.max_context_size);
    if (pressure) {
      this.#logger.warn('session %s: %s', this.#id, pressure);
      // Must follow the tool responses, if any, which are yet to be processed.
      // Otherwise the turn is over: flagging the message as processed leaves
      // it for the next one instead of starting another activation.
      output.push({
        message: { role: 'tool_event', session_id: this.#id, blocks: [{ type: 'data', mime: 'text/plain', data: pressure }] },
        processed: calls.length === 0,
      });
    }
    return { result: { output, usage: { input_size, cached_size, output_size } }, calls };
  }

  /** Runs the given calls in order, recording each response as it comes. */
  async #runTools(calls: ToolCallBlock[]): Promise<void> {
    for (const call of calls) {
      if (this.#stopping) {
        await this.#store.setToolResponse(this.#id, respond(call, NOT_EXECUTED));
        continue;
      }
      const response = await this.#callTool(call, { session_id: this.#id });
      try {
        await this.#store.setToolResponse(this.#id, response);
      } catch (err) {
        // E.g. contents that the store cannot represent. If the store itself
        // is failing this throws too, leaving the provisional response.
        this.#logger.error('session %s: failed to store the response of %s: %s', this.#id, call.tool, errToString(err));
        await this.#store.setToolResponse(this.#id, respond(call, 'error: the call was executed but its result could not be stored.'));
      }
    }
  }

  async #callTool(call: ToolCallBlock, context: MessageContext): Promise<ToolRespBlock> {
    let response: DataBlock[];
    try {
      response = await this.#tools.callTool(call.tool, call.params, context);
    } catch (err) {
      response = [{ type: 'data', mime: 'text/plain', data: `error: ${errToString(err)}` }];
    }
    this.#logger.info('session %s: %s(%s)', context.session_id, call.tool, JSON.stringify(call.params));
    return { type: 'tool_resp', call_id: call.call_id, response };
  }

}
