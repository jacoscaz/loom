# @loom/lib-runner

Runs an agent, given a model, a store, a prompt provider and any number of
tool servers.

```ts
import { AgentRunner } from '@loom/lib-runner';

const runner = new AgentRunner({
  name: 'my-agent',
  completion_model,
  store,
  prompts: {
    getSystemPrompt: ({ session_type }) => {
      return session_type === 'interactive' ? 'You are concise and helpful.' : '';
    },
  },
});

await runner.addToolServer(new TimeToolServer());
await runner.init();
```

See [@loom/agent-sage](../agent-sage/README.md) for a complete example.

## Prompts

The system prompt of a session is made of a default prompt followed by the one
returned by the agent's own `PromptProvider`.

The default prompt tells the agent its name, the type of the session, its channel
and the description of the latter, if any. It also includes the skills declared
by tool servers, which are left out of compaction sessions.

Providers receive the same information, so that prompts can be tailored to each
session.

## Lifecycle

The store must be opened before calling `init()`, which starts the tool servers
and resumes interactive sessions with unprocessed messages, such as those
received right before a crash. `stop()` stops the tool servers without waiting for
running turns; closing the store is up to the caller. Interactive turns that are
cut short resume at the next boot.

Tool calls are stored before running them. The results of calls made together are
stored once all of them are over. Calls that are interrupted, for instance by a
crash, are not made again: the agent is told that they may or may not have taken
effect.

A PID file, `loom-agent-<name>.pid` in the working directory by default,
prevents the same agent from running twice.

## Sessions

Each channel has its own session. Messages that tool servers address to a channel
are added to its active session, which is created if needed. What the agent writes
in that session is handed back to the tool server the channel belongs to, which
decides what to do with it.

Messages can also be addressed to a session, such as the results of a command
running in the background. They are dropped, with a warning, if the session is not
loaded: child sessions are unloaded at the end of their only turn, all others when
the process exits. The latter are loaded again when something happens on their
channel.

The store keeps track of the tokens used by each session and of when it was last
activated. When the prompt of a session grows beyond 50% of the model's
`max_context_size` a message is added to the session suggesting compaction. A
second one, beyond 75%, requires it. Each message is added once, when the
threshold is crossed, and again only if the session shrinks and grows back.

## Tools

Agents can manage sessions via the built-in `session` tool server:

- `run_sync` runs a child session and waits for its results.
- `run_async` runs a child session in the background and delivers its results as
  an event.
- `compact` replaces older messages in the current session with a summary.
- `list` lists the channels that messages can be sent to, with their descriptions.
  Only channels with an active interactive session are included.
- `send` sends a message to the session of one of those channels, which receives
  it as an event. It does not wait for a reply. This is how background sessions,
  such as those started by reminders, reach users.

## Environment variables

`readEnv<T>()` reads environment variables, converting and validating them
against a TypeScript type. This requires compiling with [Runtyped]'s type
reflection.

[Runtyped]: https://github.com/runtyped/runtyped
