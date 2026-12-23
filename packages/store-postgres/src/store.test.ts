
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert';
import { type Message, type TextBlock, type ToolRespBlock } from '@loom/lib-proto';
import { type Logger } from 'pinetto';
import { getDB, type PostgresOpts, sql } from './database/client.js';
import { PostgresStore } from './store.js';

const url = process.env['LOOM_TEST_POSTGRES_URL'];

const logger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} } as unknown as Logger;

const text = (data: string): TextBlock => ({ type: 'data', mime: 'text/plain', data });
const resp = (call_id: string, data: string): ToolRespBlock => ({ type: 'tool_resp', call_id, response: [text(data)] });
const usage = { input_size: 0, cached_size: 0, output_size: 0 };

describe('PostgresStore', { skip: url ? false : 'LOOM_TEST_POSTGRES_URL not set' }, () => {

  const schema = `store_test_${process.pid}`;
  let opts: PostgresOpts;
  let store: PostgresStore;

  before(async () => {
    const { hostname, port, username, password, pathname } = new URL(url!);
    opts = { hostname, port: Number(port || 5432), username, password, database: pathname.slice(1), schema, logger };
    store = new PostgresStore(opts, logger);
    await store.open();
  });

  after(async () => {
    await store.close();
    const db = await getDB(opts);
    await sql`DROP SCHEMA ${sql.id(schema)} CASCADE`.execute(db);
    await db.destroy();
  });

  // test('responses to tool calls can be replaced until they are processed', async () => {
  //   await store.ensureSession('s1', undefined);
  //   await store.insertMessage('s1', { role: 'user', blocks: [text('go')] });
  //   const agent: Message = { role: 'agent', session_id: 's1', blocks: [
  //     { type: 'tool_call', call_id: 'c1', tool: 't', params: {} },
  //     { type: 'tool_call', call_id: 'c2', tool: 't', params: {} },
  //   ] };
  //   await store.getMessagesForActivation('s1', async () => ({
  //     output: [
  //       { message: agent, processed: true },
  //       { message: { role: 'tool_resp', session_id: 's1', blocks: [resp('c1', 'tbd'), resp('c2', 'tbd')] }, processed: false },
  //     ],
  //     usage,
  //   }));
  //   // Arrives while the tools are running.
  //   await store.insertMessage('s1', { role: 'user', blocks: [text('late')] });
  //   await store.setToolResponse('s1', resp('c2', 'ok'));
  //   const history = await store.getSessionMessages('s1');
  //   assert.deepStrictEqual(history.map(m => m.role), ['user', 'agent', 'tool_resp', 'user']);
  //   assert.deepStrictEqual(history[2]!.blocks, [resp('c1', 'tbd'), resp('c2', 'ok')]);
  //   assert.deepStrictEqual(await store.getIDsOfSessionsWithUnprocessedMessages('interactive'), ['s1']);
  //   await assert.rejects(store.setToolResponse('s1', resp('c3', 'ok')), /no pending response/);
  //   await assert.rejects(store.setToolResponse('s1', resp('c1', 'a\0b')), 'NUL is not supported by jsonb');
  //   await store.setToolResponse('s1', resp('c1', 'fallback'));
  //   await store.getMessagesForActivation('s1', async () => ({ output: [], usage }));
  //   await assert.rejects(store.setToolResponse('s1', resp('c1', 'late')), /no pending response/);
  // });

  // test('getSessionType returns the type of existing sessions', async () => {
  //   assert.strictEqual(await store.getSessionType('unknown'), undefined);
  //   await store.ensureSession('task', undefined, 'background');
  //   assert.strictEqual(await store.getSessionType('task'), 'background');
  // });

  test('upsertSession replaces an active session with a different tool server or type', async () => {
    const { id: first } = await store.upsertSession('telegram', 'takeover', 'interactive');
    assert.strictEqual((await store.upsertSession('telegram', 'takeover', 'interactive')).id, first);
    const { id: second } = await store.upsertSession('other', 'takeover', 'interactive');
    const { id: third } = await store.upsertSession('other', 'takeover', 'background');
    assert.strictEqual(new Set([first, second, third]).size, 3);
    assert.deepStrictEqual(await store.getActiveSessionForChannel('takeover'), {
      session_id: third, channel_id: 'takeover', tool_server: 'other', session_type: 'background',
    });
    assert.strictEqual(await store.getActiveSessionForChannel('unknown'), undefined);
  });

  test('pending sessions only include the active session of each channel', async () => {
    const { id: first } = await store.upsertSession('telegram', 'pending', 'interactive');
    const { id: second } = await store.upsertSession('telegram', 'pending', 'background');
    for (const id of [first, second]) {
      await store.insertMessage(id, { role: 'user', blocks: [text('hi')] });
    }
    const info = { session_id: second, channel_id: 'pending', tool_server: 'telegram', session_type: 'background' };
    assert.deepStrictEqual(await store.getSessionsWithUnprocessedMessages(), [info]);
    assert.deepStrictEqual(await store.getSessionsWithUnprocessedMessages('interactive'), []);
  });

  test('getActiveSessions lists the active session of each channel, latest first', async () => {
    const { id: older } = await store.upsertSession('telegram', 'list:1', 'interactive', undefined, 'old name');
    const { id: newer } = await store.upsertSession('telegram', 'list:2', 'interactive');
    const { id: idle } = await store.upsertSession('telegram', 'list:3', 'interactive');
    const { id: task } = await store.upsertSession('notes', 'list:4', 'background');
    // Replaced, hence no longer active.
    await store.upsertSession('telegram', 'list:5', 'interactive');
    await store.upsertSession('telegram', 'list:5', 'background');
    for (const id of [older, newer]) {
      await store.insertMessage(id, { role: 'user', blocks: [{ type: 'data', mime: 'text/plain', data: 'hi' }] });
      await store.getMessagesForActivation(id, async () => ({ output: [], usage: { input_size: 0, cached_size: 0, output_size: 0 } }));
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    // Descriptions are replaced when given and kept otherwise.
    await store.upsertSession('telegram', 'list:1', 'interactive', undefined, 'new name');
    await store.upsertSession('telegram', 'list:1', 'interactive');
    const listed = (await store.getActiveSessions('interactive')).filter(s => s.channel_id.startsWith('list:'));
    assert.deepStrictEqual(listed.map(s => [s.session_id, s.description]), [[newer, null], [older, 'new name'], [idle, null]]);
    assert.ok(listed[0]!.activated_at instanceof Date);
    assert.strictEqual(listed[2]!.activated_at, null);
    assert.ok((await store.getActiveSessions()).some(s => s.session_id === task));
  });

});
