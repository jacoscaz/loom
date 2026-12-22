import { describe, test } from 'node:test';
import assert from 'node:assert';
import { MemoryStore } from './store.js';

/**
 * Channel<->session mapping tests, mirroring the semantics of
 * store-postgres' sessions table (channel_id + channel_active with a
 * partial unique index: at most one active session per channel). Resolving
 * or generating session ids is up to the caller: see lib-runner's
 * runner.test.ts.
 */

describe('MemoryStore channels', () => {

  test('channel without a session resolves to undefined', async () => {
    const store = new MemoryStore();
    assert.strictEqual(await store.getActiveSessionForChannel('telegram:1'), undefined);
  });

  test('ensureSession(session, channel) creates and binds the active session', async () => {
    const store = new MemoryStore();
    const id = await store.ensureSession('s1', 'telegram:1');
    assert.strictEqual(id, 's1');
    assert.strictEqual(await store.getActiveSessionForChannel('telegram:1'), 's1');
    await store.close();
  });

  test('ensureSession with a known (session, channel) pair is idempotent', async () => {
    const store = new MemoryStore();
    await store.ensureSession('s1', 'telegram:1');
    assert.strictEqual(await store.ensureSession('s1', 'telegram:1'), 's1');
    assert.strictEqual(await store.getActiveSessionForChannel('telegram:1'), 's1');
    await store.close();
  });

  test('setActiveSessionForChannel overwrites the previous active session', async () => {
    const store = new MemoryStore();
    await store.ensureSession('s1', 'telegram:1');
    await store.setActiveSessionForChannel('telegram:1', 's-explicit');
    assert.strictEqual(await store.getActiveSessionForChannel('telegram:1'), 's-explicit');
    await store.close();
  });

  test('ensureSession with an unknown explicit id and no channel stays detached', async () => {
    const store = new MemoryStore();
    const id = await store.ensureSession('s-explicit', undefined);
    assert.strictEqual(id, 's-explicit');
    assert.strictEqual(await store.getActiveSessionForChannel('telegram:1'), undefined);
    await store.close();
  });

  test('ensureSession binds and activates the channel for an unknown explicit id', async () => {
    const store = new MemoryStore();
    const id = await store.ensureSession('s-explicit', 'telegram:1');
    assert.strictEqual(id, 's-explicit');
    assert.strictEqual(await store.getActiveSessionForChannel('telegram:1'), 's-explicit');
    // Repeating the same pair stays idempotent.
    assert.strictEqual(await store.ensureSession('s-explicit', 'telegram:1'), 's-explicit');
    assert.strictEqual(await store.getActiveSessionForChannel('telegram:1'), 's-explicit');
    await store.close();
  });

  test('ensureSession rejects a session bound to a different channel', async () => {
    const store = new MemoryStore();
    await store.ensureSession('s1', 'telegram:1');
    await assert.rejects(
      () => store.ensureSession('s1', 'telegram:2'),
      /different channel/,
    );
    await store.close();
  });

  test('getSessionChannel returns the channel a session is bound to', async () => {
    const store = new MemoryStore();
    await store.ensureSession('s1', 'telegram:1');
    await store.ensureSession('s2', undefined);
    assert.strictEqual(await store.getSessionChannel('s1'), 'telegram:1');
    assert.strictEqual(await store.getSessionChannel('s2'), undefined);
    assert.strictEqual(await store.getSessionChannel('missing'), undefined);
    await store.close();
  });

  test('close() clears channel bindings', async () => {
    const store = new MemoryStore();
    await store.ensureSession('s1', 'telegram:1');
    await store.close();
    assert.strictEqual(await store.getActiveSessionForChannel('telegram:1'), undefined);
  });

});
