# @loom/lib-tools

The `ToolServer` class, used to implement tool servers. Tool servers run in the
same process as the agent, giving it tools to call and skills that teach it how to
use them. They can also exchange messages with the agent's sessions.

## Usage

```ts
import { ToolServer } from '@loom/lib-tools';

const server = new ToolServer('echo');

server.addTool<{ text: string }>('say', 'Echoes the given text back', async ({ text }) => {
  return [{ type: 'data', mime: 'text/plain', data: text }];
});

await runner.addToolServer(server);
```

Agents see the names of tools prefixed with that of their server, such as
`echo_say`. Handlers also receive the ID of the session making the call, as the
`session_id` property of their second argument.

The JSON schema of a tool's parameters is derived from their TypeScript type,
which is also used to validate calls. This requires the package defining the
tool to be compiled with [Runtyped]'s type reflection.

## Skills

Servers can also declare skills, which teach agents when and how to use their
tools:

```ts
server.addSkill('echoing', 'Use the echo_say tool to repeat a piece of text.');
```

[@loom/lib-runner](../lib-runner/README.md) adds them to the system prompt.
Refer to tools by their prefixed name, as that is the one agents see.

Tools and skills must be added before the server is added to the runner: those
added later are ignored.

## Messages

Servers that need to reach the agent on their own initiative, for instance because
a user wrote something, extend `ToolServer`:

```ts
class ChatToolServer extends ToolServer {

  override async start() {
    // Connect to the chat, calling onChatMessage() for each message.
  }

  override async stop() {
    // Disconnect.
  }

  async onChatMessage(chat_id: string, text: string) {
    await this.sendAsyncToolServerMessage(
      { role: 'user', blocks: [{ type: 'data', mime: 'text/plain', data: text }] },
      {
        tool_server: this.name,
        channel_id: `chat:${chat_id}`,
        session_type: 'interactive',
        description: `Chat #${chat_id}`,
      },
    );
  }

  override async receiveAsyncAgentMessage(message: AgentMessage, context: AsyncMessageContext) {
    // Send the contents of the message to the chat identified by the context.
  }

}
```

- `sendAsyncToolServerMessage()` sends a message to the session of a channel, which
  is created if needed, or to a specific session if the context only holds a
  `session_id`. It resolves once the message has been stored. The optional
  `description` tells agents who or what is on the other side of the channel.
- `receiveAsyncAgentMessage()` receives what the agent writes in the sessions of the
  server's channels, including its thinking and tool calls. Servers that send
  messages to channels must override it, even if only to ignore what they receive.

[Runtyped]: https://github.com/runtyped/runtyped
