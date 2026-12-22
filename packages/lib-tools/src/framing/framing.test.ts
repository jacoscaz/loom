import { describe, test } from "node:test";
import assert from "node:assert";
import { PassThrough } from "node:stream";
import { encodeMessage, readMessages } from "./framing.js";
import type { Message, TextBlock, UserMessage } from "@loom/lib-proto";
import { waitFor } from "@loom/lib-utils";

const text = (data: string): TextBlock => ({ type: 'data', mime: 'text/plain', data });
const userSays = (data: string): Message => ({ role: 'user', session_id: 's1', blocks: [text(data)] });

const collect = (stream: PassThrough) => {
  const messages: Message[] = [];
  const detach = readMessages(stream, async (message) => { messages.push(message); });
  return { messages, detach };
};

describe("readMessages", () => {

  test("delivers every message when several arrive in one chunk", async () => {
    const stream = new PassThrough();
    const { messages } = collect(stream);
    stream.write(encodeMessage(userSays('a')) + encodeMessage(userSays('b')) + encodeMessage(userSays('c')));
    await waitFor(() => messages.length === 3);
    assert.deepStrictEqual(messages, [userSays('a'), userSays('b'), userSays('c')]);
  });

  test("reassembles a message split across chunks", async () => {
    const stream = new PassThrough();
    const { messages } = collect(stream);
    const raw = encodeMessage(userSays('split me'));
    stream.write(raw.slice(0, 5));
    stream.write(raw.slice(5, 20));
    stream.write(raw.slice(20));
    await waitFor(() => messages.length === 1);
    assert.deepStrictEqual(messages, [userSays('split me')]);
  });

  test("keeps multi-byte characters intact across chunk boundaries", async () => {
    const stream = new PassThrough();
    const { messages } = collect(stream);
    const raw = Buffer.from(encodeMessage(userSays('héllo wörld 🧶')));
    // Split inside the 4-byte emoji sequence.
    const cut = raw.indexOf(Buffer.from('🧶')) + 2;
    stream.write(raw.subarray(0, cut));
    stream.write(raw.subarray(cut));
    await waitFor(() => messages.length === 1);
    assert.deepStrictEqual(messages, [userSays('héllo wörld 🧶')]);
  });

  test("discards invalid lines without affecting subsequent messages", async () => {
    const stream = new PassThrough();
    const { messages } = collect(stream);
    stream.write('not json\n');
    stream.write('{"type":"not_a_block"}\n');
    stream.write('\n');
    stream.write(encodeMessage(userSays('ok')));
    await waitFor(() => messages.length === 1);
    assert.deepStrictEqual(messages, [userSays('ok')]);
  });

  test("processes messages sequentially, in order", async () => {
    const stream = new PassThrough();
    const seen: string[] = [];
    let in_flight = 0;
    let max_in_flight = 0;
    readMessages(stream, async (message) => {
      in_flight += 1;
      max_in_flight = Math.max(max_in_flight, in_flight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      seen.push(((message as UserMessage).blocks[0] as TextBlock).data!);
      in_flight -= 1;
    });
    stream.write(encodeMessage(userSays('1')) + encodeMessage(userSays('2')));
    stream.write(encodeMessage(userSays('3')));
    await waitFor(() => seen.length === 3);
    assert.deepStrictEqual(seen, ['1', '2', '3']);
    assert.strictEqual(max_in_flight, 1);
  });

  test("keeps reading after a handler throws", async () => {
    const stream = new PassThrough();
    const seen: string[] = [];
    readMessages(stream, async (message) => {
      const data = ((message as UserMessage).blocks[0] as TextBlock).data!;
      if (data === 'bad') throw new Error('handler failure');
      seen.push(data);
    });
    stream.write(encodeMessage(userSays('bad')) + encodeMessage(userSays('good')));
    await waitFor(() => seen.length === 1);
    assert.deepStrictEqual(seen, ['good']);
  });

  test("stops delivering messages once detached", async () => {
    const stream = new PassThrough();
    const { messages, detach } = collect(stream);
    stream.write(encodeMessage(userSays('before')));
    await waitFor(() => messages.length === 1);
    detach();
    stream.write(encodeMessage(userSays('after')));
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepStrictEqual(messages, [userSays('before')]);
  });

});
