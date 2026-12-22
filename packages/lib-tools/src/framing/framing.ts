import { is } from "@runtyped/type";
import { StringDecoder } from "node:string_decoder";
import type { Readable } from "node:stream";
import { Block, Message } from "@loom/lib-proto";

/**
 * Upper bound for a single buffered line. Partial lines exceeding this are
 * dropped; the remainder of the line will then fail to parse and be discarded.
 */
export const MAX_LINE_LENGTH = 16 * 1024 * 1024;

export const encodeMessage = (message: Message): string => {
  return JSON.stringify(message) + '\n';
};

/**
 * Reads newline-delimited JSON blocks from `stream` and invokes `onBlock` for
 * each valid block, strictly one at a time and in order. The stream is paused
 * while blocks are being processed. Lines that are not valid JSON or not valid
 * blocks are discarded, as are errors thrown by `onBlock`.
 *
 * Returns a function that detaches the reader from the stream.
 */
export const readMessages = (stream: Readable, onMessage: (message: Message) => Promise<void>): () => void => {

  // Decoding via StringDecoder keeps multi-byte characters intact when they
  // are split across chunks.
  const decoder = new StringDecoder('utf8');
  const queue: Message[] = [];
  let buffer = '';
  let draining = false;
  let detached = false;

  const parseLine = (line: string) => {
    if (line.trim().length === 0) {
      return;
    }
    try {
      const maybe_message = JSON.parse(line);
      if (is<Message>(maybe_message)) {
        queue.push(maybe_message);
      }
      // TODO: report discarded lines
    } catch (err) {
      // TODO: report discarded lines
    }
  };

  const drain = async () => {
    if (draining) {
      return;
    }
    draining = true;
    stream.pause();
    while (queue.length > 0) {
      try {
        await onMessage(queue.shift()!);
      } catch (err) {
        // errors in handlers must not break the read loop
      }
    }
    draining = false;
    if (!detached) {
      stream.resume();
    }
  };

  const onData = (data: Buffer | string) => {
    buffer += typeof data === 'string' ? data : decoder.write(data);
    let start = 0;
    let idx: number;
    while ((idx = buffer.indexOf('\n', start)) !== -1) {
      parseLine(buffer.slice(start, idx));
      start = idx + 1;
    }
    buffer = buffer.slice(start);
    if (buffer.length > MAX_LINE_LENGTH) {
      buffer = '';
    }
    if (queue.length > 0) {
      void drain();
    }
  };

  stream.on('data', onData);

  return () => {
    detached = true;
    stream.off('data', onData);
  };
};
