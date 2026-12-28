// import { describe, test } from 'node:test';
// import assert from 'node:assert';
// import { AbstractCompletionModel, type CompletionQueryOpts, type CompletionQueryResult } from '@loom/lib-models';
// import type { AgentMessage, DataBlock, Message, SessionType, TextBlock, ToolCallBlock, ToolRespBlock, UserMessage } from '@loom/lib-proto';
// import { LocalToolServer } from '@loom/lib-tools';
// import { MemoryStore } from '@loom/store-memory';
// import { AgentRunner } from './agent-runner.js';

// const text = (data: string): TextBlock => ({ type: 'data', mime: 'text/plain', data });
// const userSays = (data: string, ids: { session_id?: string, channel_id?: string } = {}): UserMessage => ({ role: 'user', blocks: [text(data)], ...ids });
// const roles = (history: Message[]) => history.map(m => m.role);

// type Reply = (opts: CompletionQueryOpts) => AgentMessage['blocks'] | Promise<AgentMessage['blocks']>;

// /** Answers every query with the blocks returned by the given function. */
// class FakeModel extends AbstractCompletionModel {

//   readonly queries: CompletionQueryOpts[] = [];
//   readonly #reply: Reply;
//   /** Prompt size reported for the next queries of session s1. */
//   input_size = 0;

//   constructor(reply: Reply) {
//     super({ model: 'fake', api_key: '', timeout: 5_000, max_output_size: 1_000, max_context_size: 1_000 });
//     this.#reply = reply;
//   }

//   protected async _query(opts: CompletionQueryOpts): Promise<CompletionQueryResult> {
//     this.queries.push(opts);
//     const input_size = opts.session_id === 's1' ? this.input_size : 0;
//     const blocks = await this.#reply(opts);
//     return {
//       messages: [{ role: 'agent', session_id: opts.session_id!, blocks }],
//       input_size,
//       cached_size: 0,
//       output_size: 1,
//     };
//   }

// }

// const setup = (reply: Reply = () => [text('pong')], store = new MemoryStore()) => {
//   const model = new FakeModel(reply);
//   // Never init()-ed: these tests need neither the pid file nor tool servers.
//   const runner = new AgentRunner({
//     name: 'test',
//     completion_model: model,
//     store,
//     log_level: 'error',
//     prompts: { getSystemPrompt: () => 'You are a test.' },
//   });
//   return { store, model, runner };
// };

// describe('AgentRunner session resolution', () => {

//   test('generates a session for a channel without an active one', async () => {
//     const { store, runner } = setup();
//     await runner.receive(userSays('ping', { channel_id: 'telegram:1' }));
//     await runner.idle();
//     const id = await store.getActiveSessionForChannel('telegram:1');
//     assert.ok(id);
//     assert.match(id, /^[0-9a-f-]{36}$/, 'generated id must be a UUID');
//     assert.deepStrictEqual(roles(await store.getSessionMessages(id)), ['user', 'agent']);
//   });

//   test('falls back to the active session of the channel', async () => {
//     const { store, runner } = setup();
//     await store.ensureSession('s1', 'telegram:1');
//     await runner.receive(userSays('one', { channel_id: 'telegram:1' }));
//     await runner.idle();
//     await runner.receive(userSays('two', { channel_id: 'telegram:1' }));
//     await runner.idle();
//     assert.strictEqual(await store.getActiveSessionForChannel('telegram:1'), 's1');
//     assert.deepStrictEqual(roles(await store.getSessionMessages('s1')), ['user', 'agent', 'user', 'agent']);
//   });

//   test('follows the channel when its active session changes', async () => {
//     const { store, runner } = setup();
//     await store.ensureSession('s1', 'telegram:1');
//     await runner.receive(userSays('one', { channel_id: 'telegram:1' }));
//     await store.setActiveSessionForChannel('telegram:1', 's2');
//     await runner.receive(userSays('two', { channel_id: 'telegram:1' }));
//     await runner.idle();
//     assert.deepStrictEqual(roles(await store.getSessionMessages('s1')), ['user', 'agent']);
//     assert.deepStrictEqual(roles(await store.getSessionMessages('s2')), ['user', 'agent']);
//   });

//   test('an explicit session wins over the active one and takes over the channel', async () => {
//     const { store, runner } = setup();
//     await store.ensureSession('s1', 'telegram:1');
//     await runner.receive(userSays('ping', { session_id: 's-explicit', channel_id: 'telegram:1' }));
//     await runner.idle();
//     assert.deepStrictEqual(await store.getSessionMessages('s1'), []);
//     assert.deepStrictEqual(roles(await store.getSessionMessages('s-explicit')), ['user', 'agent']);
//     assert.strictEqual(await store.getActiveSessionForChannel('telegram:1'), 's-explicit');
//   });

//   test('routes messages without a channel by their explicit session', async () => {
//     const { store, runner } = setup();
//     await runner.receive(userSays('ping', { session_id: 's-solo' }));
//     await runner.idle();
//     assert.deepStrictEqual(roles(await store.getSessionMessages('s-solo')), ['user', 'agent']);
//   });

//   test('rejects an explicit session bound to a different channel', async () => {
//     const { store, runner } = setup();
//     await store.ensureSession('s1', 'telegram:1');
//     await assert.rejects(
//       runner.receive(userSays('ping', { session_id: 's1', channel_id: 'telegram:2' })),
//       /different channel/,
//     );
//     assert.deepStrictEqual(await store.getSessionMessages('s1'), []);
//   });

//   test('rejects user messages from a different channel for a session that is already loaded', async () => {
//     const { runner } = setup();
//     await runner.receive(userSays('one', { session_id: 's1', channel_id: 'telegram:1' }));
//     await runner.idle();
//     await assert.rejects(
//       runner.receive(userSays('two', { session_id: 's1', channel_id: 'telegram:2' })),
//       /different channel/,
//     );
//   });

//   test('accepts tool events from other channels for a session that is already loaded', async () => {
//     const { store, runner } = setup();
//     await runner.receive(userSays('one', { session_id: 's1', channel_id: 'telegram:1' }));
//     await runner.idle();
//     // E.g. the shell tool reporting on a background process.
//     await runner.receive({ role: 'tool_event', session_id: 's1', channel_id: 'child_process:42', blocks: [text('done')] });
//     await runner.idle();
//     assert.deepStrictEqual(roles(await store.getSessionMessages('s1')), ['user', 'agent', 'tool_event', 'agent']);
//     assert.strictEqual(await store.getActiveSessionForChannel('telegram:1'), 's1');
//     assert.strictEqual(await store.getActiveSessionForChannel('child_process:42'), undefined);
//   });

//   test('concurrent messages on a new channel share one session', async () => {
//     const { store, model, runner } = setup();
//     await Promise.all([
//       runner.receive(userSays('one', { channel_id: 'telegram:1' })),
//       runner.receive(userSays('two', { channel_id: 'telegram:1' })),
//     ]);
//     await runner.idle();
//     assert.strictEqual(new Set(model.queries.map(q => q.session_id)).size, 1);
//     const id = await store.getActiveSessionForChannel('telegram:1');
//     assert.strictEqual((await store.getSessionMessages(id!)).filter(m => m.role === 'user').length, 2);
//   });

// });

// describe('AgentRunner resume', () => {

//   test('starts a turn only for sessions with unprocessed messages', async () => {
//     const { store, model, runner } = setup();
//     await store.insertMessage('s1', userSays('ping', { session_id: 's1' }));
//     await store.ensureSession('s2', undefined);
//     assert.deepStrictEqual(await runner.resume(), ['s1']);
//     await runner.idle();
//     assert.deepStrictEqual(model.queries.map(q => q.session_id), ['s1']);
//     assert.deepStrictEqual(roles(await store.getSessionMessages('s1')), ['user', 'agent']);
//     assert.deepStrictEqual(await runner.resume(), []);
//   });

//   test('resumes sessions that are bound to a channel', async () => {
//     const { store, runner } = setup();
//     await store.ensureSession('s1', 'telegram:1');
//     await store.insertMessage('s1', userSays('ping', { session_id: 's1', channel_id: 'telegram:1' }));
//     assert.deepStrictEqual(await runner.resume(), ['s1']);
//     await runner.idle();
//     assert.deepStrictEqual(roles(await store.getSessionMessages('s1')), ['user', 'agent']);
//   });

//   test('resumed sessions know their channel and only accept messages from it', async () => {
//     const { store, model, runner } = setup();
//     await store.ensureSession('s1', 'telegram:1');
//     await store.insertMessage('s1', userSays('ping', { session_id: 's1', channel_id: 'telegram:1' }));
//     await runner.resume();
//     await runner.idle();
//     assert.match(model.queries[0]!.system_prompt, /channel="telegram:1"/);
//     await runner.receive(userSays('again', { channel_id: 'telegram:1' }));
//     await runner.idle();
//     assert.deepStrictEqual(roles(await store.getSessionMessages('s1')), ['user', 'agent', 'user', 'agent']);
//     await assert.rejects(
//       runner.receive(userSays('intruder', { session_id: 's1', channel_id: 'telegram:2' })),
//       /different channel/,
//     );
//   });

// });

// describe('AgentRunner idle', () => {

//   test('waits for the turn started by a message that arrived during a failed one', async () => {
//     let attempts = 0;
//     const { store, runner } = setup(async () => {
//       attempts += 1;
//       if (attempts === 1) {
//         await runner.receive(userSays('two', { session_id: 's1' }));
//         throw new Error('model down');
//       }
//       return [text('pong')];
//     });
//     await runner.receive(userSays('one', { session_id: 's1' }));
//     await runner.idle();
//     assert.strictEqual(attempts, 2);
//     assert.deepStrictEqual(roles(await store.getSessionMessages('s1')), ['user', 'user', 'agent']);
//   });

// });

// describe('AgentRunner session metrics', () => {

//   // The maximum context size of the fake model is 1000.
//   const notices = async (store: MemoryStore) => (await store.getSessionMessages('s1'))
//     .filter(m => m.role === 'tool_event')
//     .map(m => (m.blocks[0] as TextBlock).data!.split(':')[0]);

//   const grow = async ({ model, runner }: ReturnType<typeof setup>, ...sizes: number[]) => {
//     for (const size of sizes) {
//       model.input_size = size;
//       await runner.receive(userSays('ping', { session_id: 's1' }));
//       await runner.idle();
//     }
//   };

//   test('are updated at every activation', async () => {
//     const ctx = setup();
//     await grow(ctx, 100, 200);
//     const { activated_at, ...counts } = (await ctx.store.getSessionMetrics('s1'))!;
//     assert.ok(activated_at);
//     assert.deepStrictEqual(counts, { prompt_size: 200, input_tokens_count: 300, cached_tokens_count: 0, output_tokens_count: 2 });
//   });

//   test('compaction is suggested beyond 50% and required beyond 75%, once each', async () => {
//     const ctx = setup();
//     await grow(ctx, 500);
//     assert.deepStrictEqual(await notices(ctx.store), []);
//     await grow(ctx, 501, 600, 750);
//     assert.deepStrictEqual(await notices(ctx.store), ['Compaction suggested']);
//     await grow(ctx, 751, 900);
//     assert.deepStrictEqual(await notices(ctx.store), ['Compaction suggested', 'Compaction required']);
//   });

//   test('sessions that shrink and grow back are notified again', async () => {
//     const ctx = setup();
//     await grow(ctx, 900, 100, 600);
//     assert.deepStrictEqual(await notices(ctx.store), ['Compaction required', 'Compaction suggested']);
//   });

//   test('sessions compacted upon crossing a threshold are not notified', async () => {
//     const ctx = setup((opts) => {
//       if (opts.session_id !== 's1' || opts.messages.at(-1)!.role !== 'user') return [text('ok')];
//       ctx.model.input_size = 100;
//       return [{ type: 'tool_call', call_id: 'c1', tool: 'session_compact', params: {} }];
//     });
//     // Reported by the query that calls the tool, unlike the size set above.
//     ctx.model.input_size = 900;
//     await ctx.runner.receive(userSays('ping', { session_id: 's1' }));
//     await ctx.runner.idle();
//     assert.deepStrictEqual(await notices(ctx.store), []);
//   });

//   test('a notice at the end of a turn waits for the next one', async () => {
//     const ctx = setup();
//     await grow(ctx, 600);
//     assert.strictEqual(ctx.model.queries.length, 1);
//     await grow(ctx, 610);
//     assert.deepStrictEqual(roles(ctx.model.queries[1]!.messages), ['user', 'agent', 'tool_event', 'user']);
//   });

//   test('a notice in the middle of a turn follows the tool responses', async () => {
//     const ctx = setup((opts) => opts.messages.at(-1)!.role === 'user'
//       ? [{ type: 'tool_call', call_id: 'c1', tool: 'missing', params: {} }]
//       : [text('ok')]);
//     await grow(ctx, 600);
//     assert.deepStrictEqual(roles(ctx.model.queries[1]!.messages), ['user', 'agent', 'tool_resp', 'tool_event']);
//     assert.strictEqual(ctx.model.queries.length, 2);
//   });

// });

// describe('AgentRunner session tools', () => {

//   const lastText = (opts: CompletionQueryOpts) => (opts.messages.at(-1)!.blocks.at(-1) as TextBlock).data;

//   /** Makes s1 call the given tool on 'go'; all other sessions use `child`. */
//   const setupTool = (tool: string, params: Record<string, unknown>, child: Reply) => setup((opts) => {
//     if (opts.session_id !== 's1') return child(opts);
//     return lastText(opts) === 'go' ? [{ type: 'tool_call', call_id: 'c1', tool, params }] : [text('ok')];
//   });

//   const say = async ({ runner }: ReturnType<typeof setup>, data: string) => {
//     await runner.receive(userSays(data, { session_id: 's1' }));
//     await runner.idle();
//   };

//   /** Ten exchanges, of which compaction keeps the last eight by default. */
//   const compact = async (child: Reply, params: { keep_recent?: number } = {}) => {
//     const ctx = setupTool('session_compact', params, child);
//     for (let i = 0; i < 10; i += 1) {
//       await say(ctx, `m${i}`);
//     }
//     const before = await ctx.store.getSessionMessages('s1');
//     await say(ctx, 'go');
//     return { ...ctx, before, after: await ctx.store.getSessionMessages('s1') };
//   };

//   const toolResponse = (history: Message[]) => {
//     const block = history.find(m => m.role === 'tool_resp')!.blocks[0]!;
//     assert.ok(block.type === 'tool_resp');
//     assert.strictEqual(block.call_id, 'c1');
//     return (block.response[0] as TextBlock).data!;
//   };

//   /** The summary must be labelled, so as not to pass for the user's words. */
//   const assertSummary = (message: Message) => {
//     assert.strictEqual(message.blocks.length, 2);
//     assert.match((message.blocks[0] as TextBlock).data!, /^\[Automated recap, not a message from the user\./);
//     assert.deepStrictEqual(message.blocks[1], text('SUMMARY'));
//   };

//   test('session_compact replaces old messages with a summary and answers the call', async () => {
//     const { model, before, after } = await compact(() => [text('SUMMARY')]);
//     assertSummary(after[0]!);
//     assert.deepStrictEqual(after.slice(1, 17), before.slice(4));
//     assert.deepStrictEqual(roles(after.slice(17)), ['user', 'agent', 'tool_resp', 'agent']);
//     assert.match(toolResponse(after), /^compaction complete: .*Do not write another summary\..*continue it now/);
//     const [query] = model.queries.filter(q => q.session_id !== 's1');
//     assert.deepStrictEqual(query!.tools, [], 'the compaction session must have no tools');
//   });

//   test('session_compact preserves the newest keep_recent messages', async () => {
//     const { before, after } = await compact(() => [text('SUMMARY')], { keep_recent: 3 });
//     assertSummary(after[0]!);
//     assert.deepStrictEqual(after.slice(1, 4), before.slice(-3));
//     assert.deepStrictEqual(roles(after.slice(4)), ['user', 'agent', 'tool_resp', 'agent']);
//   });

//   test('session_compact reports when there is nothing to compact', async () => {
//     const { before, after } = await compact(() => [text('SUMMARY')], { keep_recent: 100 });
//     assert.deepStrictEqual(after.slice(0, before.length), before);
//     assert.match(toolResponse(after), /^nothing to compact/);
//   });

//   test('session_compact rejects invalid values of keep_recent', async () => {
//     for (const keep_recent of [0, -1, 1.5]) {
//       const { before, after } = await compact(() => [text('SUMMARY')], { keep_recent });
//       assert.deepStrictEqual(after.slice(0, before.length), before);
//       assert.match(toolResponse(after), /^error: .*Invalid keep_recent/);
//     }
//   });

//   const failures: Record<string, Reply> = {
//     'the model fails': () => { throw new Error('model down'); },
//     'the model refuses': () => [{ type: 'refusal', reason: 'no' }],
//     'the summary is blank': () => [text(' ')],
//   };

//   for (const [name, child] of Object.entries(failures)) {
//     test(`session_compact preserves the history when ${name}`, async () => {
//       const { before, after } = await compact(child);
//       assert.deepStrictEqual(after.slice(0, before.length), before);
//       assert.match(toolResponse(after), /^error: /);
//     });
//   }

//   test('session_run_sync reports a failed child session', async () => {
//     const ctx = setupTool('session_run_sync', { prompt: 'work' }, () => { throw new Error('model down'); });
//     await say(ctx, 'go');
//     assert.match(toolResponse(await ctx.store.getSessionMessages('s1')), /^error: .*model down/);
//   });

//   test('failed child sessions are not resumed', async () => {
//     for (const [tool, params] of [['session_run_sync', { prompt: 'work' }], ['session_compact', {}]] as const) {
//       const ctx = setupTool(tool, params, () => { throw new Error('model down'); });
//       for (let i = 0; i < 10; i += 1) {
//         await say(ctx, `m${i}`);
//       }
//       await say(ctx, 'go');
//       assert.strictEqual((await ctx.store.getIDsOfSessionsWithUnprocessedMessages()).length, 1, tool);
//       const queries = ctx.model.queries.length;
//       assert.deepStrictEqual(await ctx.runner.resume(), [], tool);
//       await ctx.runner.idle();
//       assert.strictEqual(ctx.model.queries.length, queries, tool);
//     }
//   });

//   test('session_run_sync reports a child session that runs out of steps', async () => {
//     const ctx = setupTool('session_run_sync', { prompt: 'work', max_steps: 1 }, () => [
//       { type: 'tool_call', call_id: 'c2', tool: 'missing', params: {} },
//     ]);
//     await say(ctx, 'go');
//     assert.match(toolResponse(await ctx.store.getSessionMessages('s1')), /^error: .*stopped after 1 steps/);
//   });

//   test('session_run_sync accepts a child session that completes on its last step', async () => {
//     const ctx = setupTool('session_run_sync', { prompt: 'work', max_steps: 1 }, () => [text('done')]);
//     await say(ctx, 'go');
//     assert.strictEqual(toolResponse(await ctx.store.getSessionMessages('s1')), 'done');
//   });

//   test('session_run_async reports a failed child session', async () => {
//     const ctx = setupTool('session_run_async', { prompt: 'work' }, () => { throw new Error('model down'); });
//     await say(ctx, 'go');
//     // Results may be delivered right after runner.idle() resolves.
//     let event: Message | undefined;
//     for (let i = 0; i < 200 && !event; i += 1) {
//       await new Promise(resolve => setTimeout(resolve, 5));
//       event = (await ctx.store.getSessionMessages('s1')).find(m => m.role === 'tool_event');
//     }
//     assert.match((event?.blocks[0] as TextBlock).data!, /^error: .*model down/);
//     await ctx.runner.idle();
//   });

// });

// describe('AgentRunner tool calls', () => {

//   const call = (tool: string, call_id: string): ToolCallBlock => ({ type: 'tool_call', call_id, tool, params: {} });

//   /** Calls the given tools once, then ends the turn. */
//   const callOnce = (...tools: string[]): Reply => ({ messages }) => {
//     return messages.at(-1)!.role === 'user' ? tools.map((tool, i) => call(tool, `c${i}`)) : [text('done')];
//   };

//   const addTools = async ({ runner }: ReturnType<typeof setup>, tools: Record<string, () => DataBlock[] | Promise<DataBlock[]>>) => {
//     const server = new LocalToolServer('x');
//     for (const [name, handler] of Object.entries(tools)) {
//       server.addTool<{}>(name, name, handler);
//     }
//     await runner.tools.addLocalServer(server);
//   };

//   const responses = async (store: MemoryStore, id = 's1') => (await store.getSessionMessages(id))
//     .filter(m => m.role === 'tool_resp')
//     .flatMap(m => m.blocks as ToolRespBlock[])
//     .map(b => (b.response[0] as TextBlock).data!);

//   test('are stored, with provisional responses, before any tool runs', async () => {
//     const ctx = setup(callOnce('x_one', 'x_two'));
//     const seen: string[][] = [];
//     const record = async (data: string) => {
//       assert.deepStrictEqual(roles(await ctx.store.getSessionMessages('s1')), ['user', 'agent', 'tool_resp']);
//       seen.push((await responses(ctx.store)).map(r => r.split(' ')[1] ?? r));
//       return [text(data)];
//     };
//     await addTools(ctx, { one: () => record('1'), two: () => record('2') });
//     await ctx.runner.receive(userSays('go', { session_id: 's1' }));
//     await ctx.runner.idle();
//     assert.deepStrictEqual(seen, [['interrupted', 'interrupted'], ['1', 'interrupted']]);
//     assert.deepStrictEqual(await responses(ctx.store), ['1', '2']);
//     assert.deepStrictEqual(roles(await ctx.store.getSessionMessages('s1')), ['user', 'agent', 'tool_resp', 'agent']);
//   });

//   test('do not run if they cannot be stored', async () => {
//     class FailingStore extends MemoryStore {
//       override async getMessagesForActivation(...[id, handler]: Parameters<MemoryStore['getMessagesForActivation']>) {
//         return await super.getMessagesForActivation(id, async (history) => {
//           await handler(history);
//           throw new Error('store down');
//         });
//       }
//     }
//     const ctx = setup(callOnce('x_send'), new FailingStore());
//     let sent = 0;
//     await addTools(ctx, { send: () => { sent += 1; return [text('sent')]; } });
//     await ctx.runner.receive(userSays('go', { session_id: 's1' }));
//     await ctx.runner.idle();
//     assert.strictEqual(sent, 0);
//   });

//   test('interrupted by a crash are not repeated upon resuming', async () => {
//     const store = new MemoryStore();
//     let sent = 0;
//     const crashed = setup(callOnce('x_done', 'x_send'), store);
//     let started!: () => void;
//     const running = new Promise<void>((resolve) => { started = resolve; });
//     await addTools(crashed, {
//       done: () => [text('ok')],
//       // The process dies after the side effect, before the tool returns.
//       send: () => { sent += 1; started(); return new Promise(() => {}); },
//     });
//     await crashed.runner.receive(userSays('go', { session_id: 's1' }));
//     await running;

//     const resumed = setup(() => [text('checking')], store);
//     await addTools(resumed, { send: () => { sent += 1; return [text('sent')]; } });
//     assert.deepStrictEqual(await resumed.runner.resume(), ['s1']);
//     await resumed.runner.idle();
//     assert.strictEqual(sent, 1);
//     const [done, send] = await responses(store);
//     assert.strictEqual(done, 'ok');
//     assert.match(send!, /interrupted.*may or may not have taken effect/);
//     assert.deepStrictEqual(roles(resumed.model.queries[0]!.messages), ['user', 'agent', 'tool_resp']);
//   });

//   test('are answered even if their result cannot be stored', async () => {
//     class PickyStore extends MemoryStore {
//       override async setToolResponse(id: string, response: ToolRespBlock) {
//         if ((response.response[0] as TextBlock).data!.includes('\0')) throw new Error('unsupported character');
//         await super.setToolResponse(id, response);
//       }
//     }
//     const ctx = setup(callOnce('x_nul'), new PickyStore());
//     await addTools(ctx, { nul: () => [text('a\0b')] });
//     await ctx.runner.receive(userSays('go', { session_id: 's1' }));
//     await ctx.runner.idle();
//     assert.match((await responses(ctx.store))[0]!, /executed but its result could not be stored/);
//     assert.strictEqual(ctx.model.queries.length, 2);
//   });

//   test('stop() waits for the running tool, skips the others and leaves the turn to be resumed', async () => {
//     const ctx = setup(callOnce('x_slow', 'x_next'));
//     let next = 0;
//     let stopped: Promise<void> | undefined;
//     await addTools(ctx, {
//       slow: async () => {
//         stopped = ctx.runner.stop();
//         await new Promise(resolve => setTimeout(resolve, 20));
//         return [text('finished')];
//       },
//       next: () => { next += 1; return [text('ran')]; },
//     });
//     await ctx.runner.receive(userSays('go', { session_id: 's1' }));
//     while (!stopped) await new Promise(resolve => setTimeout(resolve, 1));
//     await stopped;
//     const [slow, skipped] = await responses(ctx.store);
//     assert.strictEqual(slow, 'finished');
//     assert.match(skipped!, /not executed/);
//     assert.strictEqual(next, 0);
//     // Messages are still accepted, but wait for the next boot too.
//     await ctx.runner.receive(userSays('late', { session_id: 's1' }));
//     await ctx.runner.idle();
//     assert.strictEqual(ctx.model.queries.length, 1);

//     const resumed = setup(() => [text('done')], ctx.store);
//     assert.deepStrictEqual(await resumed.runner.resume(), ['s1']);
//     await resumed.runner.idle();
//     assert.deepStrictEqual(roles(await ctx.store.getSessionMessages('s1')), ['user', 'agent', 'tool_resp', 'user', 'agent']);
//   });

//   test('stop() does not wait forever', async () => {
//     const store = new MemoryStore();
//     const model = new FakeModel(callOnce('x_hang'));
//     const runner = new AgentRunner({
//       name: 'test', completion_model: model, store, log_level: 'error', stop_timeout: 10,
//       prompts: { getSystemPrompt: () => '' },
//     });
//     let started = false;
//     await addTools({ store, model, runner }, { hang: () => { started = true; return new Promise(() => {}); } });
//     await runner.receive(userSays('go', { session_id: 's1' }));
//     while (!started) await new Promise(resolve => setTimeout(resolve, 1));
//     await runner.stop();
//   });

// });

// describe('AgentRunner child sessions', () => {

//   const typeOf = (opts: CompletionQueryOpts) => /type="(\w+)"/.exec(opts.system_prompt)![1] as SessionType;

//   /**
//    * Makes s1 run a child session, which in turn calls x_async: a tool that
//    * pushes an event to the session calling it after the given delay.
//    */
//   const setupChild = async (delay: number) => {
//     const active = new Map<string, number>();
//     const stats = { max_active: 0 };
//     let child_id: string | undefined;
//     const ctx = setup(async (opts) => {
//       const id = opts.session_id!;
//       active.set(id, (active.get(id) ?? 0) + 1);
//       stats.max_active = Math.max(stats.max_active, active.get(id)!);
//       await new Promise(resolve => setTimeout(resolve, 20));
//       active.set(id, active.get(id)! - 1);
//       if (opts.messages.length > 1) return [text('done')];
//       if (id === 's1') return [{ type: 'tool_call', call_id: 'c1', tool: 'session_run_sync', params: { prompt: 'work' } }];
//       child_id = id;
//       return [{ type: 'tool_call', call_id: 'c2', tool: 'x_async', params: {} }];
//     });
//     const server = new LocalToolServer('x');
//     let delivered!: Promise<void>;
//     server.addTool<{}>('async', 'async', (_params, { session_id }) => {
//       delivered = new Promise(resolve => setTimeout(resolve, delay))
//         .then(() => server.sendMessage({ role: 'tool_event', session_id, blocks: [text('event')] }));
//       return [text('started')];
//     });
//     await ctx.runner.tools.addLocalServer(server);
//     await ctx.runner.receive(userSays('go', { session_id: 's1' }));
//     await ctx.runner.idle();
//     await delivered;
//     await ctx.runner.idle();
//     return { ...ctx, stats, child_id: child_id! };
//   };

//   test('process events that arrive while they run, one activation at a time', async () => {
//     const { store, model, stats, child_id } = await setupChild(5);
//     assert.strictEqual(stats.max_active, 1);
//     assert.deepStrictEqual(roles(await store.getSessionMessages(child_id)), ['user', 'agent', 'tool_resp', 'agent', 'tool_event', 'agent']);
//     const types = model.queries.filter(q => q.session_id === child_id).map(typeOf);
//     assert.deepStrictEqual(new Set(types), new Set(['background']));
//   });

//   test('are not brought back by events that arrive once they are over', async () => {
//     const { store, model, child_id } = await setupChild(150);
//     assert.deepStrictEqual(roles(await store.getSessionMessages(child_id)), ['user', 'agent', 'tool_resp', 'agent', 'tool_event']);
//     assert.strictEqual(model.queries.filter(q => q.session_id === child_id).length, 2);
//   });

//   test('cut short by stop() are reported as failed to their parent', async () => {
//     let stopped: Promise<void> | undefined;
//     const ctx = setup((opts) => {
//       if (opts.session_id === 's1') return [{ type: 'tool_call', call_id: 'c1', tool: 'session_run_sync', params: { prompt: 'work' } }];
//       stopped = ctx.runner.stop();
//       return [text('partial'), { type: 'tool_call', call_id: 'c2', tool: 'missing', params: {} }];
//     });
//     await ctx.runner.receive(userSays('go', { session_id: 's1' }));
//     while (!stopped) await new Promise(resolve => setTimeout(resolve, 1));
//     await stopped;
//     const block = (await ctx.store.getSessionMessages('s1')).at(-1)!.blocks[0] as ToolRespBlock;
//     assert.match((block.response[0] as TextBlock).data!, /^error: .*session stopped/);
//   });

// });
