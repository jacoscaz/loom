import { describe, test } from "node:test";
import assert from "node:assert";
import type { Message } from "./messages.js";
import { getCompactionLength } from "./compaction.js";

const session_id = 's1';
const user = (): Message => ({ role: 'user', session_id, blocks: [{ type: 'data', mime: 'text/plain', data: 'hi' }] });
const call = (call_id: string): Message => ({ role: 'agent', session_id, blocks: [{ type: 'tool_call', call_id, tool: 't', params: {} }] });
const resp = (call_id: string): Message => ({ role: 'tool_resp', session_id, blocks: [{ type: 'tool_resp', call_id, response: [] }] });

describe('getCompactionLength', () => {

  test('keeps the most recent processed messages', () => {
    const history = [user(), user(), user(), user()];
    assert.strictEqual(getCompactionLength(history, 4, 3), 1);
    assert.strictEqual(getCompactionLength(history, 4, 4), 0);
    assert.strictEqual(getCompactionLength(history, 4, 10), 0);
    assert.strictEqual(getCompactionLength([], 0, 1), 0);
  });

  test('does not count unprocessed messages among those to keep', () => {
    assert.strictEqual(getCompactionLength([user(), user(), user(), user()], 2, 1), 1);
  });

  test('keeps a tool call together with its response', () => {
    assert.strictEqual(getCompactionLength([user(), call('a'), resp('a'), user()], 4, 2), 1);
    assert.strictEqual(getCompactionLength([user(), call('a'), resp('a'), user()], 4, 1), 3);
  });

  test('keeps a tool call whose response is not adjacent to it', () => {
    assert.strictEqual(getCompactionLength([user(), call('a'), user(), resp('a'), user()], 5, 3), 1);
  });

  test('keeps a tool call whose response has yet to be processed', () => {
    assert.strictEqual(getCompactionLength([user(), call('a'), resp('a')], 2, 0), 1);
  });

});
