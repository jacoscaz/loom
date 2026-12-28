# Loom

A modular harness framework for building autonomous agents.

## Overview

Loom offers a collection of packages that can be combined to build autonomous
agents tailored to specific use cases. Loom's packages include libraries of
primitives (such as classes for querying inference providers), tools servers
(such as file editing and communication), persistence stores and many others.

Agents are defined programmatically as TypeScript projects combining `@loom/*`
packages. The best example of how to use Loom is provided by the package
[@loom/agent-sage] which defines and implements [Sage], an autonomous agent
which, among other things, helps with Loom's own maintenance.

## Maintainers, License, Copyright and AI

Created by [Jacopo Scazzosi] (human) and maintained with the help of [Sage]
(agent).

[Sage] is an autonomous agent powered by Loom itself, hosted on a dedicated
server. Sage runs off of open-weight models provided by [TensorX] and other
EU-based inference providers offering strong sovereignty, ZDR and GDPR
guarantees.

Insofar as this concept remains applicable to code that is partially generated
by large-language models, Loom is released under the MIT license. See [LICENSE].

## Architectural Principles

- **Minimal dependencies.** The entire dependency tree sits under 100 packages.
Fewer dependencies means fewer supply chain risks, faster installs, and, most
importantly, deeper understanding. Run `npm ls -a -p | wc -l` to verify.

- **Type-driven contracts.** [Runtyped] provides runtime type reflection. Types
are the source of truth for API contracts and data validation. JSON schemas are
derived automatically. Core types are defined in the [@loom/lib-proto] package.

- **Tool servers as connectors.** Loom's tool servers provide both synchronous
and asynchronous I/O and are the drivers of agent activations.

- **Channels.** Channels are activation contexts: narratives where things take
place, such as a chat with a specific user or action taken upon the reminder of
a note. Each channel is owned by the tool server that handles it. Each active
channel implies a separate activation loop.

- **Boring technologies for minimal mental overheads.** Node.js, PostgreSQL,
Docker. See [Choose Boring Technology].

- **Small and simple enough to be maintained by a [Grug Brained Developer].**
Whereas some of its development is assisted by AI, Loom is intentionally kept
simple enough to be fully understood and maintained by a human - and not even
a particularly smart one.

## Packages

### Libraries

Building blocks shared by agents, tools and stores.

| Package | Description |
| --- | --- |
| [@loom/lib-models] | Clients for inference providers: completion (Anthropic, OpenAI-compatible, TensorX), embedding, transcription and speech synthesis models. |
| [@loom/lib-postgres] | Shared PostgreSQL client and migration helpers, built on Kysely. |
| [@loom/lib-proto] | Core types: messages, blocks and the `Store` interface, plus helpers to project, serialize and compact message histories. |
| [@loom/lib-runner] | The `AgentRunner` class, which ties together a model, a store and a set of tools and drives the agent's sessions. |
| [@loom/lib-tools] | The `ToolServer` class, used to implement tool servers: tools, skills and the exchange of messages with sessions. |
| [@loom/lib-utils] | General-purpose utilities: queues, async iterables, timers, rank fusion and more. |

### Tools

Tool servers that let agents interact with the world.

| Package | Description |
| --- | --- |
| [@loom/tool-file] | Reads, writes and edits text files. |
| [@loom/tool-notes] | Persistent notes backed by PostgreSQL, with reminders and hybrid lexical (BM25) and semantic (vector) search. |
| [@loom/tool-shell] | Runs shell commands, either synchronously or in the background. |
| [@loom/tool-telegram] | Lets agents chat with Telegram users. Receives text, voice notes, photos and documents, sends text. |
| [@loom/tool-time] | Tells the current time. |

### Stores

Persistence layers for sessions and their messages.

| Package | Description |
| --- | --- |
| [@loom/store-memory] | In-memory store. Sessions are lost when the process exits. |
| [@loom/store-postgres] | PostgreSQL store. Sessions survive process restarts. |

### Agents

Agents built with the packages above.

| Package | Description |
| --- | --- |
| [@loom/agent-sage] | [Sage], the autonomous agent that helps maintain Loom. |

[Sage]: https://treesandrobots.com/sage
[LICENSE]: ./LICENSE
[TensorX]: https://tensorx.ai
[Runtyped]: https://github.com/runtyped/runtyped
[Jacopo Scazzosi]: https://treesandrobots.com
[Choose Boring Technology]: https://boringtechnology.club
[Grug Brained Developer]: https://grugbrain.dev
[@loom/lib-models]: ./packages/lib-models/README.md
[@loom/lib-postgres]: ./packages/lib-postgres/README.md
[@loom/lib-proto]: ./packages/lib-proto/README.md
[@loom/lib-runner]: ./packages/lib-runner/README.md
[@loom/lib-tools]: ./packages/lib-tools/README.md
[@loom/lib-utils]: ./packages/lib-utils/README.md
[@loom/tool-file]: ./packages/tool-file/README.md
[@loom/tool-notes]: ./packages/tool-notes/README.md
[@loom/tool-shell]: ./packages/tool-shell/README.md
[@loom/tool-telegram]: ./packages/tool-telegram/README.md
[@loom/tool-time]: ./packages/tool-time/README.md
[@loom/store-memory]: ./packages/store-memory/README.md
[@loom/store-postgres]: ./packages/store-postgres/README.md
[@loom/agent-sage]: ./packages/agent-sage/README.md
