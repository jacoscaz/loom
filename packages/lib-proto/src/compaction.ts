
import type { Message } from "./messages.js";

/**
 * Whether splitting `history` at `index` would leave a tool response in the
 * second half without the call it answers, which providers reject.
 */
const orphansToolResponse = (history: readonly Message[], index: number): boolean => {
  const called = new Set<string>();
  for (const message of history.slice(0, index)) {
    for (const block of message.blocks) {
      if (block.type === 'tool_call') called.add(block.call_id);
    }
  }
  return history.slice(index).some(message => message.blocks.some(block => {
    return block.type === 'tool_resp' && called.has(block.call_id);
  }));
};

/**
 * Returns how many messages, from the start of `history`, are to be replaced
 * by a summary. Shared by all stores, so that they compact alike.
 *
 * @param history the entire history of the session, in the order in which the
 *   model sees it: processed messages first, then unprocessed ones
 * @param processed how many messages of `history` have been processed;
 *   unprocessed ones are never compacted
 * @param keep_recent how many processed messages to keep, at least. More are
 *   kept if needed to keep tool calls together with their responses.
 */
export const getCompactionLength = (history: readonly Message[], processed: number, keep_recent: number): number => {
  let length = Math.max(0, processed - keep_recent);
  while (length > 0 && orphansToolResponse(history, length)) {
    length -= 1;
  }
  return length;
};
