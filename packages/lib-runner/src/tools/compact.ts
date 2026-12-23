
import {
  type UserMessage,
  type Message,
  isTextBlock,
  PROJECT_COMPACTION_OPTS,
  projectMessages,
  SERIALIZE_COMPACTION_OPTS,
  serializeMessages,
} from "@loom/lib-proto";

import {
  type LocalToolServer,
  ToolServerManager,
} from "@loom/lib-tools";

import { type SessionToolServerOpts } from "./server.js";
import { runSession } from "./helpers.js";


const COMPACT_NAME = 'compact';

const COMPACT_DESCRIPTION = `
Compacts the current session to free up context, replacing older messages with
a summary. Details that do not make it into the summary are lost.

- keep_recent: how many of the newest messages to preserve as they are (default:
  16, minimum: 1). A few more may be kept so as not to separate tool calls from
  their results. Lower values free up more context.
`;

/**
 * Precedes the summary in the history. The summary is stored as a user message:
 * unlabelled, it reads as something the user wrote or as an example to follow.
 */
const SUMMARY_LABEL = `[Automated recap, not a message from the user. It replaces the older messages of this session, which have been compacted. The messages that follow are more recent: where they differ from the recap, they prevail.]`;

const COMPACTED_RESPONSE = `compaction complete: older messages have been replaced with a summary, now at the start of this session. Do not write another summary. If you were in the middle of a task, continue it now from where you left off.`;

const NOT_COMPACTED_RESPONSE = 'nothing to compact: no messages older than those to keep';

interface CompactParams {
  keep_recent?: number;
}

const MIN_KEEP_RECENT = 1;
const DEFAULT_KEEP_RECENT = 16;

/**
 * Counts the messages of the exchange that led to the ongoing compaction: the
 * agent message making the call and those it was made in reaction to.
 */
const countCurrentMessages = (history: Message[]): number => {
  const roles = history.map(message => message.role);
  const call = roles.lastIndexOf('agent');
  const previous = roles.slice(0, Math.max(call, 0)).lastIndexOf('agent');
  return call - previous;
};

export const registerCompactTool = (server: LocalToolServer, server_opts: SessionToolServerOpts) => {
  // const compaction_model = server_opts.compaction_model ?? server_opts.completion_model;
  server.addTool<CompactParams>(COMPACT_NAME, COMPACT_DESCRIPTION, async ({ keep_recent = DEFAULT_KEEP_RECENT }, { session_id }) => {
    if (!Number.isInteger(keep_recent) || keep_recent < MIN_KEEP_RECENT) {
      throw new Error(`Invalid keep_recent (expected an integer greater than or equal to ${MIN_KEEP_RECENT})`);
    }
    // The agent is still working on the current exchange: always kept.
    const current = countCurrentMessages(await server_opts.store.getSessionMessages(session_id));
    const compacted = await server_opts.store.getMessagesForCompaction(session_id, keep_recent + current, async (messages) => {
      const projected = projectMessages(messages, PROJECT_COMPACTION_OPTS);
      const serialized = serializeMessages(projected, SERIALIZE_COMPACTION_OPTS);
      const prompt = `What follows is the transcript of a session. Summarize it for your future self.`;
      const message: UserMessage = {
        role: 'user',
        blocks: [
          { type: 'data', mime: 'text/plain', data: prompt },
          { type: 'data', mime: 'text/plain', data: serialized },
        ],
      };
      const results = await runSession(server_opts, {
        type: 'compaction',
        // Compaction does not require any tool
        tools: new ToolServerManager(),
        message,
      });
      // The transcript is deleted once this handler returns: throwing is what
      // preserves it when there is no summary to replace it with.
      if (!results.some(block => isTextBlock(block) && block.data?.trim())) {
        throw new Error('compaction produced no summary');
      }
      return {
        role: 'user',
        blocks: [{ type: 'data', mime: 'text/plain', data: SUMMARY_LABEL }, ...results],
        session_id,
      };
    });
    return [{ type: 'data', mime: 'text/plain', data: compacted ? COMPACTED_RESPONSE : NOT_COMPACTED_RESPONSE }];
  });
};
