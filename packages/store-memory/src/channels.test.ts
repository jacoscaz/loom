import { describe, test } from 'node:test';
import assert from 'node:assert';
import { MemoryStore } from './store.js';

/**
 * Channel<->session mapping tests: at most one session is active for each
 * channel, mirroring the partial unique index of store-postgres' sessions
 * table (channel_id + channel_active).
 */

describe('MemoryStore channels', () => {

  test('channel without a session resolves to undefined', async () => {
    const store = new MemoryStore();
    assert.strictEqual(await store.getActiveSessionForChannel('telegram:1'), undefined);
  });

  test('upsertSession creates and activates a session for the channel', async () => {
    const store = new MemoryStore();
    const { id } = await store.upsertSession('telegram', 'telegram:1', 'interactive');
    assert.strictEqual((await store.getActiveSessionForChannel('telegram:1'))?.session_id, id);
    assert.strictEqual(await store.getActiveSessionForChannel('telegram:2'), undefined);
  });

  test('upsertSession returns the active session when everything matches', async () => {
    const store = new MemoryStore();
    const { id } = await store.upsertSession('telegram', 'telegram:1', 'interactive');
    assert.strictEqual((await store.upsertSession('telegram', 'telegram:1', 'interactive')).id, id);
    assert.strictEqual((await store.upsertSession('telegram', 'telegram:1', 'interactive', id)).id, id);
  });

  test('upsertSession replaces an active session with a different tool server or type', async () => {
    const store = new MemoryStore();
    const { id: first } = await store.upsertSession('telegram', 'telegram:1', 'interactive');
    const { id: second } = await store.upsertSession('other', 'telegram:1', 'interactive');
    const { id: third } = await store.upsertSession('other', 'telegram:1', 'background');
    assert.strictEqual(new Set([first, second, third]).size, 3);
    assert.deepStrictEqual(await store.getActiveSessionForChannel('telegram:1'), {
      session_id: third, channel_id: 'telegram:1', tool_server: 'other', session_type: 'background',
    });
  });

  test('upsertSession rejects an existing session that does not match', async () => {
    const store = new MemoryStore();
    const { id } = await store.upsertSession('telegram', 'telegram:1', 'interactive');
    await assert.rejects(store.upsertSession('telegram', 'telegram:2', 'interactive', id), /already exists/);
    await assert.rejects(store.upsertSession('other', 'telegram:1', 'interactive', id), /already exists/);
    await assert.rejects(store.upsertSession('telegram', 'telegram:1', 'background', id), /already exists/);
  });

  test('setActiveSessionForChannel replaces the active session', async () => {
    const store = new MemoryStore();
    const { id: first } = await store.upsertSession('telegram', 'telegram:1', 'interactive');
    await store.upsertSession('telegram', 'telegram:1', 'background');
    await store.setActiveSessionForChannel('telegram:1', first);
    assert.strictEqual((await store.getActiveSessionForChannel('telegram:1'))?.session_id, first);
  });

  test('setActiveSessionForChannel rejects sessions of other channels', async () => {
    const store = new MemoryStore();
    const { id: first } = await store.upsertSession('telegram', 'telegram:1', 'interactive');
    const { id: second } = await store.upsertSession('telegram', 'telegram:2', 'interactive');
    await assert.rejects(store.setActiveSessionForChannel('telegram:1', second), /no session found/);
    await assert.rejects(store.setActiveSessionForChannel('telegram:1', 'missing'), /no session found/);
    assert.strictEqual((await store.getActiveSessionForChannel('telegram:1'))?.session_id, first);
  });

  test('getSessionChannel returns the channel a session is bound to', async () => {
    const store = new MemoryStore();
    const { id } = await store.upsertSession('telegram', 'telegram:1', 'interactive');
    assert.strictEqual(await store.getSessionChannel(id), 'telegram:1');
    assert.strictEqual(await store.getSessionChannel('missing'), undefined);
  });

  test('close() clears channel bindings', async () => {
    const store = new MemoryStore();
    await store.upsertSession('telegram', 'telegram:1', 'interactive');
    await store.close();
    assert.strictEqual(await store.getActiveSessionForChannel('telegram:1'), undefined);
  });

  test('getActiveSessions lists the active session of each channel, latest first', async () => {
    const store = new MemoryStore();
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
