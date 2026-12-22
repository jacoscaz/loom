
import { describe, test } from 'node:test';
import assert from 'node:assert';
import type { ActivationOutput, ActivationUsage, Block, Message, TextBlock, ToolRespBlock } from '@loom/lib-proto';
import { MemoryStore } from './store.js';

const NO_USAGE: ActivationUsage = { input_size: 0, cached_size: 0, output_size: 0 };

/**
 * The slice of the Store interface under test, mirroring the helpers in
 * store-postgres' history.test.ts so both suites read the same.
 */
const storeOf = () => {
  const store = new MemoryStore();
  return {
    appendIncoming: (session: string, blocks: Block[]) => store.insertMessage(session, { role: 'user', session_id: session, blocks } as Message),
    activate: (session: string, handler: (history: Message[]) => Promise<ActivationOutput[]>, usage: ActivationUsage = NO_USAGE) => {
      return store.getMessagesForActivation(session, async (history) => ({ output: await handler(history), usage }));
    },
    metrics: (session: string) => store.getSessionMetrics(session),
    compact: (session: string, handler: (history: Message[]) => Promise<Message>) => store.getMessagesForCompaction(session, 16, handler),
    ensureSession: (session: string) => store.ensureSession(session, undefined),
    history: (session: string) => store.getSessionMessages(session),
    pendingSessions: () => store.getIDsOfSessionsWithUnprocessedMessages(),
    close: () => store.close(),
  };
};

type Store = ReturnType<typeof storeOf>;

const withStore = (fn: (store: Store) => Promise<void>) => async () => {
  const store = storeOf();
  try {
    await fn(store);
  } finally {
    await store.close();
  }
};

const text = (data: string): TextBlock => ({ type: 'data', mime: 'text/plain', data });
const userSays = (data: string, session = 's1'): Message => ({ role: 'user', session_id: session, blocks: [text(data)] });
const agentSays = (data: string): Message => ({ role: 'agent', session_id: 's1', blocks: [text(data)] });
const roles = (history: Message[]) => history.map(m => `${m.role}:${(m.blocks[0] as any).blocks?.[0]?.data ?? (m.blocks[0] as any).data ?? m.blocks[0]!.type}`);

describe('MemoryStore', () => {

  test('starts empty', withStore(async (store) => {
    assert.deepStrictEqual(await store.history('s1'), []);
    assert.deepStrictEqual(await store.pendingSessions(), []);
    assert.strictEqual(await store.activate('s1', async () => { throw new Error('must not be called'); }), false);
  }));

  test('incoming messages are pending until activated', withStore(async (store) => {
    await store.appendIncoming('s1', [text('hi')]);
    await store.appendIncoming('s2', [text('yo')]);
    assert.deepStrictEqual((await store.pendingSessions()).sort(), ['s1', 's2']);
    assert.deepStrictEqual(await store.history('s1'), [userSays('hi')]);
  }));

  test('activation passes the history and stores the output', withStore(async (store) => {
    await store.appendIncoming('s1', [text('hi')]);
    let seen: Message[] = [];
    const more = await store.activate('s1', async (history) => {
      seen = history;
      return [{ message: agentSays('hello'), processed: true }];
    });
    assert.strictEqual(more, true);
    assert.deepStrictEqual(seen, [userSays('hi')]);
    assert.deepStrictEqual(await store.history('s1'), [userSays('hi'), agentSays('hello')]);
    assert.deepStrictEqual(await store.pendingSessions(), []);
    assert.strictEqual(await store.activate('s1', async () => []), false);
  }));

  test('unprocessed outputs trigger another activation', withStore(async (store) => {
    await store.appendIncoming('s1', [text('hi')]);
    const resp: Block = { type: 'tool_resp', call_id: 'c1', response: [text('ok')] };
    await store.activate('s1', async () => [
      { message: { role: 'agent', session_id: 's1', blocks: [{ type: 'tool_call', call_id: 'c1', tool: 't', params: { a: 1 } }] }, processed: true },
      { message: { role: 'tool_resp', session_id: 's1', blocks: [resp] }, processed: false },
    ]);
    assert.deepStrictEqual(await store.pendingSessions(), ['s1']);
    let seen: Message[] = [];
    assert.strictEqual(await store.activate('s1', async (h) => { seen = h; return [{ message: agentSays('done'), processed: true }]; }), true);
    assert.deepStrictEqual(seen.at(-1), { role: 'tool_resp', session_id: 's1', blocks: [resp] });
    assert.deepStrictEqual(await store.pendingSessions(), []);
  }));

  test('responses to tool calls can be replaced until they are processed', async () => {
    const store = new MemoryStore();
    const resp = (call_id: string, data: string): ToolRespBlock => ({ type: 'tool_resp', call_id, response: [text(data)] });
    await store.insertMessage('s1', { role: 'tool_resp', session_id: 's1', blocks: [resp('c1', 'tbd'), resp('c2', 'tbd')] });
    const before = await store.getSessionMessages('s1');
    await store.setToolResponse('s1', resp('c2', 'ok'));
    assert.deepStrictEqual((await store.getSessionMessages('s1'))[0]!.blocks, [resp('c1', 'tbd'), resp('c2', 'ok')]);
    assert.deepStrictEqual(before[0]!.blocks, [resp('c1', 'tbd'), resp('c2', 'tbd')], 'earlier reads must not change');
    await assert.rejects(store.setToolResponse('s1', resp('c3', 'ok')), /no pending response/);
    await assert.rejects(store.setToolResponse('s2', resp('c1', 'ok')), /no pending response/);
    await store.getMessagesForActivation('s1', async () => ({ output: [], usage: NO_USAGE }));
    await assert.rejects(store.setToolResponse('s1', resp('c1', 'late')), /no pending response/);
  });

  test('getSessionType returns the type of existing sessions', async () => {
    const store = new MemoryStore();
    assert.strictEqual(await store.getSessionType('s1'), undefined);
    await store.ensureSession('s1', undefined, 'background');
    await store.ensureSession('s2', undefined);
    assert.strictEqual(await store.getSessionType('s1'), 'background');
    assert.strictEqual(await store.getSessionType('s2'), 'interactive');
  });

  test('messages arriving during an activation are ordered after its output', withStore(async (store) => {
    await store.appendIncoming('s1', [text('first')]);
    await store.activate('s1', async () => {
      await store.appendIncoming('s1', [text('second')]);
      return [{ message: agentSays('reply to first'), processed: true }];
    });
    assert.deepStrictEqual(roles(await store.history('s1')), ['user:first', 'agent:reply to first', 'user:second']);
    // ...and are still pending.
    assert.deepStrictEqual(await store.pendingSessions(), ['s1']);
    await store.activate('s1', async () => [{ message: agentSays('reply to second'), processed: true }]);
    assert.deepStrictEqual(roles(await store.history('s1')), ['user:first', 'agent:reply to first', 'user:second', 'agent:reply to second']);
  }));

  test('a failing handler changes nothing', withStore(async (store) => {
    await store.appendIncoming('s1', [text('hi')]);
    await assert.rejects(store.activate('s1', async () => { throw new Error('model down'); }), /model down/);
    assert.deepStrictEqual(await store.pendingSessions(), ['s1']);
    assert.deepStrictEqual(await store.history('s1'), [userSays('hi')]);
  }));

  test('activations update the metrics of the session', withStore(async (store) => {
    assert.strictEqual(await store.metrics('s1'), undefined);
    await store.ensureSession('s1');
    const initial = { activated_at: null, prompt_size: 0, input_tokens_count: 0, cached_tokens_count: 0, output_tokens_count: 0 };
    assert.deepStrictEqual(await store.metrics('s1'), initial);
    for (const usage of [
      { input_size: 100, cached_size: 0, output_size: 10 },
      { input_size: 80, cached_size: 60, output_size: 5 },
    ]) {
      await store.appendIncoming('s1', [text('hi')]);
      await store.activate('s1', async () => [], usage);
    }
    const { activated_at, ...counts } = (await store.metrics('s1'))!;
    assert.ok(activated_at instanceof Date);
    assert.deepStrictEqual(counts, { prompt_size: 80, input_tokens_count: 180, cached_tokens_count: 60, output_tokens_count: 15 });
    // Neither failed nor skipped activations count.
    const before = await store.metrics('s1');
    await store.activate('s1', async () => []);
    await store.appendIncoming('s1', [text('hi')]);
    await assert.rejects(store.activate('s1', async () => { throw new Error('model down'); }));
    assert.deepStrictEqual(await store.metrics('s1'), before);
  }));

  test('sessions are isolated', withStore(async (store) => {
    await store.appendIncoming('s1', [text('one')]);
    await store.appendIncoming('s2', [text('two')]);
    await store.activate('s1', async () => [{ message: agentSays('for one'), processed: true }]);
    assert.deepStrictEqual(await store.pendingSessions(), ['s2']);
    assert.deepStrictEqual(roles(await store.history('s2')), ['user:two']);
  }));

  test('ensureSession creates an empty session', withStore(async (store) => {
    await store.ensureSession('s9');
    assert.deepStrictEqual(await store.history('s9'), []);
    assert.deepStrictEqual(await store.pendingSessions(), []);
  }));

  test('pending sessions can be filtered by type', async () => {
    const store = new MemoryStore();
    await store.ensureSession('chat', undefined);
    await store.ensureSession('task', undefined, 'background');
    // The type of an existing session does not change.
    await store.ensureSession('task', undefined, 'interactive');
    for (const id of ['chat', 'task', 'implicit']) {
      await store.insertMessage(id, userSays('hi', id));
    }
    assert.deepStrictEqual(await store.getIDsOfSessionsWithUnprocessedMessages(), ['chat', 'task', 'implicit']);
    assert.deepStrictEqual(await store.getIDsOfSessionsWithUnprocessedMessages('interactive'), ['chat', 'implicit']);
    assert.deepStrictEqual(await store.getIDsOfSessionsWithUnprocessedMessages('background'), ['task']);
  });

  test('close() clears all state', withStore(async (store) => {
    await store.appendIncoming('s1', [text('hi')]);
    await store.close();
    assert.deepStrictEqual(await store.history('s1'), []);
    assert.deepStrictEqual(await store.pendingSessions(), []);
  }));

  /** Eight exchanges: as many messages as compaction always keeps. */
  const fill = async (store: Store) => {
    for (let i = 0; i < 8; i += 1) {
      await store.appendIncoming('s1', [text(`k${i}`)]);
      await store.activate('s1', async () => [{ message: agentSays(`ok k${i}`), processed: true }]);
    }
  };

  test('compaction replaces the oldest messages, in history order, with the summary', withStore(async (store) => {
    await store.appendIncoming('s1', [text('q')]);
    await store.activate('s1', async () => {
      // Arrives while the model is busy: stored before the answer to q, but
      // follows it in the history.
      await store.appendIncoming('s1', [text('late')]);
      return [{ message: agentSays('answer to q'), processed: true }];
    });
    await store.activate('s1', async () => [{ message: agentSays('answer to late'), processed: true }]);
    await fill(store);
    const before = roles(await store.history('s1'));
    await store.appendIncoming('s1', [text('pending')]);
    let compacted: string[] = [];
    assert.strictEqual(await store.compact('s1', async (history) => {
      compacted = roles(history);
      await store.appendIncoming('s1', [text('mid-compaction')]);
      return userSays('summary');
    }), true);
    assert.deepStrictEqual(compacted, ['user:q', 'agent:answer to q', 'user:late', 'agent:answer to late']);
    assert.deepStrictEqual(roles(await store.history('s1')), [
      'user:summary', ...before.slice(4), 'user:pending', 'user:mid-compaction',
    ]);
  }));

  /** An exchange with a tool call, during which another message arrives. */
  const interrupted = async (store: Store) => {
    await store.appendIncoming('s1', [text('q')]);
    await store.activate('s1', async () => {
      await store.appendIncoming('s1', [text('mid-turn')]);
      return [
        { message: { role: 'agent', session_id: 's1', blocks: [{ type: 'tool_call', call_id: 'c1', tool: 't', params: {} }] }, processed: true },
        { message: { role: 'tool_resp', session_id: 's1', blocks: [{ type: 'tool_resp', call_id: 'c1', response: [text('ok')] }] }, processed: false },
      ];
    });
  };

  test('tool responses directly follow their calls when messages arrive mid-turn', withStore(async (store) => {
    await interrupted(store);
    const expected = ['user:q', 'agent:tool_call', 'tool_resp:tool_resp', 'user:mid-turn'];
    assert.deepStrictEqual(roles(await store.history('s1')), expected);
    let seen: string[] = [];
    await store.activate('s1', async (history) => {
      seen = roles(history);
      return [{ message: agentSays('done'), processed: true }];
    });
    assert.deepStrictEqual(seen, expected);
    // The order must not change once the messages are processed.
    assert.deepStrictEqual(roles(await store.history('s1')), [...expected, 'agent:done']);
  }));

  test('the summary precedes a mid-turn message kept by compaction', withStore(async (store) => {
    await interrupted(store);
    await store.activate('s1', async () => [{ message: agentSays('done'), processed: true }]);
    // Together with 'mid-turn' and 'done', as many as compaction keeps.
    for (let i = 0; i < 7; i += 1) {
      await store.appendIncoming('s1', [text(`k${i}`)]);
      await store.activate('s1', async () => [{ message: agentSays(`ok k${i}`), processed: true }]);
    }
    const before = roles(await store.history('s1'));
    let compacted: string[] = [];
    await store.compact('s1', async (history) => {
      compacted = roles(history);
      return userSays('summary');
    });
    assert.deepStrictEqual(compacted, ['user:q', 'agent:tool_call', 'tool_resp:tool_resp']);
    assert.deepStrictEqual(roles(await store.history('s1')), ['user:summary', ...before.slice(3)]);
  }));

  test('compaction does nothing when there is nothing to compact', withStore(async (store) => {
    await fill(store);
    const before = await store.history('s1');
    const unexpected = async (): Promise<Message> => { throw new Error('unexpected call'); };
    assert.strictEqual(await store.compact('s1', unexpected), false);
    assert.strictEqual(await store.compact('unknown', unexpected), false);
    assert.deepStrictEqual(await store.history('s1'), before);
  }));

  test('a failing compaction changes nothing', withStore(async (store) => {
    await fill(store);
    await fill(store);
    const before = await store.history('s1');
    await assert.rejects(store.compact('s1', async () => { throw new Error('model down'); }), /model down/);
    assert.deepStrictEqual(await store.history('s1'), before);
  }));

});
