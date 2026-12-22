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

await runner.tools.addLocalServer(new TimeToolServer());
await runner.init();
```

See [@loom/agent-sage](../agent-sage/README.md) for a complete example.

## Prompts

The system prompt of a session is made of a default prompt followed by the one
returned by the agent's own `PromptProvider`.

The default prompt tells the agent its name, the type of the session and how its
output is used. It also includes the channel of the session, if any, and the
skills declared by tool servers, which are left out of compaction sessions.

Providers receive the same information, so that prompts can be tailored to each
session.

## Lifecycle

The store must be opened before calling `init()`, which starts the tool servers
and resumes interactive sessions with unprocessed messages, such as those
received right before a crash. `stop()` waits for running turns to reach a safe
point, for up to `stop_timeout` milliseconds (10 seconds by default), then stops
the tool servers; closing the store is up to the caller. Turns that are cut
short resume at the next boot.

Tool calls are stored before running them, and each result as soon as it is
available. Calls that are interrupted, for instance by a crash, are not made
again: the agent is told that they may or may not have taken effect.

A PID file, `loom-agent-<name>.pid` in the working directory by default,
prevents the same agent from running twice.

## Sessions

Messages pushed by tool servers are added to the session they are addressed to
or, failing that, to the active session of their channel, which is created if
needed. Child sessions run for a single turn: messages that reach them once they
are over are stored but not processed.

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

## Environment variables

`readEnv<T>()` reads environment variables, converting and validating them
against a TypeScript type. This requires compiling with [Runtyped]'s type
reflection.

[Runtyped]: https://github.com/runtyped/runtyped
