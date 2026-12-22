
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

  test('responses to tool calls can be replaced until they are processed', async () => {
    await store.ensureSession('s1', undefined);
    await store.insertMessage('s1', { role: 'user', blocks: [text('go')] });
    const agent: Message = { role: 'agent', session_id: 's1', blocks: [
      { type: 'tool_call', call_id: 'c1', tool: 't', params: {} },
      { type: 'tool_call', call_id: 'c2', tool: 't', params: {} },
    ] };
    await store.getMessagesForActivation('s1', async () => ({
      output: [
        { message: agent, processed: true },
        { message: { role: 'tool_resp', session_id: 's1', blocks: [resp('c1', 'tbd'), resp('c2', 'tbd')] }, processed: false },
      ],
      usage,
    }));
    // Arrives while the tools are running.
    await store.insertMessage('s1', { role: 'user', blocks: [text('late')] });
    await store.setToolResponse('s1', resp('c2', 'ok'));
    const history = await store.getSessionMessages('s1');
    assert.deepStrictEqual(history.map(m => m.role), ['user', 'agent', 'tool_resp', 'user']);
    assert.deepStrictEqual(history[2]!.blocks, [resp('c1', 'tbd'), resp('c2', 'ok')]);
    assert.deepStrictEqual(await store.getIDsOfSessionsWithUnprocessedMessages('interactive'), ['s1']);
    await assert.rejects(store.setToolResponse('s1', resp('c3', 'ok')), /no pending response/);
    await assert.rejects(store.setToolResponse('s1', resp('c1', 'a\0b')), 'NUL is not supported by jsonb');
    await store.setToolResponse('s1', resp('c1', 'fallback'));
    await store.getMessagesForActivation('s1', async () => ({ output: [], usage }));
    await assert.rejects(store.setToolResponse('s1', resp('c1', 'late')), /no pending response/);
  });

  test('getSessionType returns the type of existing sessions', async () => {
    assert.strictEqual(await store.getSessionType('unknown'), undefined);
    await store.ensureSession('task', undefined, 'background');
    assert.strictEqual(await store.getSessionType('task'), 'background');
  });

});
