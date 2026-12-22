# @loom/lib-tools

Primitives for implementing and managing tool servers.

- **`LocalToolServer`**: a tool server running in the same process as the agent.
- **`ProcessToolServer`**: a tool server running in a child process, exchanging
  messages with the agent over stdin and stdout.
- **`ToolServerManager`**: collects the tools and skills of multiple servers,
  prefixing the names of tools with that of their server, and routes calls to
  them.

## Usage

```ts
import { LocalToolServer, ToolServerManager } from '@loom/lib-tools';

const server = new LocalToolServer('echo');

server.addTool<{ text: string }>('say', 'Echoes the given text back', async ({ text }) => {
  return [{ type: 'data', mime: 'text/plain', data: text }];
});

const manager = new ToolServerManager();
await manager.addLocalServer(server);
await manager.start();

await manager.callTool('echo_say', { text: 'hello' }, { session_id });
```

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

Tools and skills must be added before the server is added to a manager. Child
processes must add theirs as soon as they start: those added more than a second
later are ignored.

[Runtyped]: https://github.com/runtyped/runtyped
