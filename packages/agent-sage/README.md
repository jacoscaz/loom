# @loom/agent-sage

[Sage], an autonomous agent built with Loom that, among other things, helps
with Loom's own maintenance.

Sage converses over Telegram, runs on models served by [TensorX], persists its
sessions in PostgreSQL and can use the file, notes, shell, Telegram and time
tools. See [main.ts](src/main.ts) for how these are put together and
[prompts.ts](src/prompts.ts) for its prompts.

## Configuration

Sage is configured through environment variables:

| Variable | Description |
| --- | --- |
| `LOG_LEVEL` | One of `trace`, `debug`, `info`, `warn` and `error` |
| `POSTGRES_HOSTNAME` | PostgreSQL host |
| `POSTGRES_PORT` | PostgreSQL port |
| `POSTGRES_STORE_DATABASE` | Database holding Sage's sessions |
| `POSTGRES_NOTES_DATABASE` | Database holding Sage's notes (optional, defaults to `notes`) |
| `POSTGRES_USERNAME` | PostgreSQL user |
| `POSTGRES_PASSWORD` | PostgreSQL password |
| `POSTGRES_SCHEMA` | Schema holding Sage's sessions (optional) |
| `TENSORX_API_KEY` | TensorX API key |
| `TELEGRAM_API_TOKEN` | Telegram bot token |
| `TELEGRAM_ALLOWED_USER_IDS` | Comma-separated IDs of the Telegram users allowed to talk to Sage |

Copy [.env-example](.env-example) to `.env` for a starting point.

Sessions and notes are stored in separate databases on the same server, accessed
with the same credentials. See [postgres](postgres/README.md) for a Docker setup
that creates both and includes the required extensions.

## Running

From the root of the repository:

```sh
npm run build
node --enable-source-maps --env-file=packages/agent-sage/.env packages/agent-sage/dist/main.js
```

[Sage]: https://treesandrobots.com/sage
[TensorX]: https://tensorx.ai
