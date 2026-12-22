# @loom/tool-telegram

Telegram tool server: lets agents exchange messages with Telegram users through
a bot.

```ts
import { TelegramToolServer } from '@loom/tool-telegram';

await runner.tools.addLocalServer(new TelegramToolServer({
  api_token,
  allowed_user_ids: [1234],
}));
```

Get an API token by creating a bot with [@BotFather]. Sending voice notes
requires `ffmpeg` and `ffprobe`.

## Tools

`send_text`, `send_voice`, `send_photo`, `send_document`, `file` (downloads
incoming media) and `me` (returns the identity of the bot).

A skill explains to agents how to identify senders and how to reply to them.

## Incoming messages

Once started, the server polls Telegram for new messages and forwards them to
the agent, using `telegram:<chat_id>` as their channel. Text, photos and voice
notes are forwarded as they are. Documents are only mentioned, for the agent to
download with `file`. Edited messages are ignored.

Messages that cannot be processed are dropped after three attempts.

## Security

Messages from users not listed in `allowed_user_ids` are dropped. Without it,
**anyone** can talk to the agent.

[@BotFather]: https://telegram.me/BotFather
