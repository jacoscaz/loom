
import {
  Block,
  DataBlock,
  ToolCallBlock,
  ToolDeclBlock,
  ToolRespBlock,
  ToolSkillBlock,
  ThinkingBlock,
  ThinkingRedactedBlock,
  RefusalBlock,
} from "./blocks/index.js";

import { type SessionType } from "./store.js";

/**
 *
 */
export interface BaseMessage {
  /**
   * The role of the message sender.
   */
  role: 'user' | 'agent' | 'tool_resp' | 'tool_event' | 'tool_decl' | 'tool_skill';
  /**
   * Content blocks.
   */
  blocks: Block[];
  /**
   * The ID of the session that either originated this message or that this
   * message should be added to.
   */
  session_id?: string;
  /**
   * The ID of the channel that either this message was sent on or that this
   * message should be sent on.
   */
  channel_id?: string;
  /**
   * Name of the tool server that sent this message.
   */
  tool_server?: string;
}

/**
 * A message sent by an agent.
 */
export interface AgentMessage extends BaseMessage {
  role: 'agent';
  blocks: (DataBlock | ToolCallBlock | ThinkingBlock | ThinkingRedactedBlock | RefusalBlock)[];
  session_id: string;
}

/**
 * A message sent by a user to the agent. Inbound transport messages (e.g.
 * a Telegram chat message forwarded by its tool server) carry no
 * session_id yet: the session is resolved on receipt, keyed by
 * channel_id.
 */
export interface UserMessage extends BaseMessage {
  role: 'user';
  blocks: DataBlock[];
  session_id?: string;
  channel_id?: string;
}

/**
 * A message sent by a tool server to an agent in response to one or more tool
 * calls.
 */
export interface ToolRespMessage extends BaseMessage {
  role: 'tool_resp';
  blocks: ToolRespBlock[];
  session_id: string;
}

/**
 * A message asynchronously sent by a tool server to inform the agent as to the
 * list of tools available to it.
 */
export interface ToolDeclMessage extends BaseMessage {
  role: 'tool_decl';
  blocks: ToolDeclBlock[];
}

/**
 * A message used
 */
export interface ToolSkillMessage extends BaseMessage {
  role: 'tool_skill';
  blocks: ToolSkillBlock[];
}

/**
 * A message asynchronously sent by a tool server to inform the agent as to an
 * event associated with a session but that took place independently of it.
 */
export interface ToolEventMessage extends BaseMessage {
  role: 'tool_event';
  blocks: DataBlock[];
  /**
   * Events about a thing of their own (e.g. a note reminder) have no session
   * yet: they address their channel only, and the runner resolves the
   * session from it, or creates one.
   */
  session_id?: string;
  channel_id?: string;
}

/**
 * A conversation message: an ordered list of blocks attributed to a role.
 *
 * Everything that used to be a distinct message type is a block here:
 * tool calls ride in agent messages, tool responses and incoming
 * envelopes in user messages.
 */
export type Message = AgentMessage | UserMessage | ToolRespMessage | ToolDeclMessage | ToolEventMessage | ToolSkillMessage;

/**
 * The messages a tool server may spontaneously push to its client: events
 * about things that happened outside the conversation, and user messages
 * forwarded from the transport the server implements.
 */
export type AsyncToolServerMessage = ToolEventMessage | UserMessage;

/**
 * A tool call is made synchronously with respect to the activation loop.
 * Therefore, the session_id is always available by definition and does not
 * need to be resolved. Other bits of context information, such channel_id
 * and session_type, are available in the session runner.
 */
export interface ToolCallContext {
  session_id: string;
}

/**
 * When a message is sent asynchronously with respect to the activation loop
 * the session_id may need to be resolved from the context in which the message
 * is sent/received.
 */
export type AsyncMessageContext =
  | { session_id: string }
  | {
      channel_id: string;
      tool_server: string;
      session_type: SessionType;
      /**
       * Who or what is on the other side of the channel, e.g. the name of a
       * user. Helps the agent choose which session to send a message to.
       */
      description?: string;
    };
