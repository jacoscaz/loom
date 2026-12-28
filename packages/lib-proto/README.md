# @loom/lib-proto

Core types shared by all of Loom's packages, with utilities to work with them.

```ts
import type { UserMessage } from '@loom/lib-proto';

const message: UserMessage = {
  role: 'user',
  channel_id: 'telegram:1234',
  blocks: [{ type: 'data', mime: 'text/plain', data: 'Hello!' }],
};
```

## Concepts

- **Block**: a unit of content, such as text, an image, audio, the model's
  thinking, a tool call or the response to one.
- **Message**: a list of blocks with a role: `user`, `agent`, `tool_resp`
  (responses to tool calls), `tool_event` (events pushed by tools), `tool_decl`
  (declarations of available tools) or `tool_skill` (declarations of skills).
- **Skill**: a name and a description, declared by a tool server to teach agents
  when and how to use its tools.
- **Session**: a history of messages. Sessions are either `interactive`,
  `background` or `compaction`.
- **Channel**: where messages come from and go to, such as a Telegram chat. Each
  channel belongs to a tool server and has one active session at a time. Tool
  servers can describe who or what is on the other side.
- **Context**: what a message is addressed to. Tool calls always have a session
  (`ToolCallContext`), while messages exchanged outside of them are addressed to
  either a session or a channel (`AsyncMessageContext`).
- **Store**: the interface implemented by persistence layers, such as
  [@loom/store-memory](../store-memory/README.md) and
  [@loom/store-postgres](../store-postgres/README.md).

## Utilities

- `projectMessages()` selects which contents of a history to keep, for instance
  by dropping thinking blocks or truncating long texts.
- `serializeMessages()` renders a history as text.
- `getCompactionLength()` returns how many messages of a history to replace
  with a summary, keeping tool calls together with their responses.
