# @loom/tool-telegram

Telegram tool server: lets agents exchange messages with Telegram users through
a bot.

```ts
import { TelegramToolServer } from '@loom/tool-telegram';

await runner.addToolServer(new TelegramToolServer({
  api_token,
  allowed_user_ids: [1234],
}));
```

Get an API token by creating a bot with [@BotFather].

## Tools

`send_text` (sends a message to any chat), `file` (downloads incoming media) and
`me` (returns the identity of the bot).

A skill explains to agents how to identify senders and how to reply to them.

## Incoming messages

Once started, the server polls Telegram for new messages and forwards them to
the agent, using `telegram:<chat_id>` as their channel: each chat has its own
session. Channels are described by the type of the chat and the name of the user or
group. Text, photos and voice
notes are forwarded as they are. Documents are only mentioned, for the agent to
download with `file`. Edited messages are ignored.

Messages that cannot be processed are dropped after three attempts.

## Outgoing messages

What the agent writes in the session of a chat is sent to that chat as plain text:
no tool is needed to reply. Its thinking (🧠) and the names of the tools it calls
(🛠️) are sent too, each as a message of its own.

## Security

Messages from users not listed in `allowed_user_ids` are dropped. Without it,
**anyone** can talk to the agent.

Everyone in a chat can read the agent's thinking, which may include details from
notes, files and other sessions.

[@BotFather]: https://telegram.me/BotFather
