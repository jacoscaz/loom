import { describe, test } from 'node:test';
import assert from 'node:assert';
import { AbstractCompletionModel, type CompletionQueryOpts, type CompletionQueryResult } from '@loom/lib-models';
import type { AgentMessage, TextBlock, UserMessage } from '@loom/lib-proto';
import { MemoryStore } from '@loom/store-memory';
import { AgentRunner } from './agent-runner.js';

const text = (data: string): TextBlock => ({ type: 'data', mime: 'text/plain', data });
const userSays = (data: string, ids: { session_id?: string; channel_id?: string } = {}): UserMessage => ({ role: 'user', blocks: [text(data)], ...ids });

/** Replies with "pong" to every query, recording the prompts it was given. */
class FakeModel extends AbstractCompletionModel {

  readonly queries: CompletionQueryOpts[] = [];

  constructor() {
    super({ model: 'fake', api_key: '', timeout: 5_000, max_output_size: 1_000, max_context_size: 1_000 });
  }

  protected async _query(opts: CompletionQueryOpts): Promise<CompletionQueryResult> {
    this.queries.push(opts);
    const message: AgentMessage = { role: 'agent', session_id: opts.session_id!, blocks: [text('pong')] };
    return { messages: [message], input_size: 0, cached_size: 0, output_size: 1 };
  }

}

const setup = (store = new MemoryStore()) => {
  const model = new FakeModel();
  // Never init()-ed: these tests need neither the pid file nor tool servers.
  const runner = new AgentRunner({
    name: 'test',
    completion_model: model,
    store,
    log_level: 'error',
    prompts: { getSystemPrompt: (opts) => `<session>${opts.session_description ?? ''}</session>` },
  });
  return { store, model, runner };
};

describe('Session descriptions', () => {

  test('the description is stored and rendered in the system prompt', async () => {
    const { store, model, runner } = setup();
    await runner.receiveToolServerPushMessage(userSays('ping'), {
      channel_id: 'telegram:1', tool_server: 'telegram', session_type: 'interactive', description: 'Telegram chat with Jacopo',
    });
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.match(model.queries[0]!.system_prompt, /<session>Telegram chat with Jacopo<\/session>/);
    const active = await store.getActiveSessions('interactive');
    assert.strictEqual(active.find(s => s.channel_id === 'telegram:1')?.description, 'Telegram chat with Jacopo');
  });

  test('a resumed session keeps the description it had stored', async () => {
    const store = new MemoryStore();
    // First boot: the session is created with a description and a message
    // left unprocessed (as after a crash).
    const first = setup(store);
    await store.upsertSession('telegram', 'telegram:1', 'interactive', undefined, 'Telegram chat with Jacopo');
    const { session_id } = (await store.getActiveSessionForChannel('telegram:1'))!;
    await store.insertMessage(session_id, userSays('ping', { session_id, channel_id: 'telegram:1' }));

    // Second boot: resume() reads the description back from the store.
    const second = setup(store);
    assert.deepStrictEqual(await second.runner.resume(), [session_id]);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.match(second.model.queries[0]!.system_prompt, /<session>Telegram chat with Jacopo<\/session>/);
  });

  test('a newer description replaces the stored one and reaches a running session', async () => {
    const { store, model, runner } = setup();
    const context = { channel_id: 'telegram:1', tool_server: 'telegram', session_type: 'interactive' as const };
    await runner.receiveToolServerPushMessage(userSays('one'), { ...context, description: 'old name' });
    await new Promise(resolve => setTimeout(resolve, 50));
    await runner.receiveToolServerPushMessage(userSays('two'), { ...context, description: 'new name' });
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.match(model.queries.at(-1)!.system_prompt, /<session>new name<\/session>/);
    assert.strictEqual((await store.getActiveSessions('interactive'))[0]!.description, 'new name');
  });

});
