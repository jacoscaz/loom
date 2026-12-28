# @loom/tool-notes

Notes tool server: persistent, searchable notes backed by Postgres.

```ts
const notes = new NotesToolServer({
  embedding_model: embeddingModel('openai', { model, api_key, dimensions: 1536 }),
  postgres: { hostname, port, database, username, password, schema },
  logger,
});
await runner.addToolServer(notes);
```

Requires the `vector` and `pg_textsearch` extensions, see [postgres](../agent-sage/postgres/README.md).
The database is migrated when the server starts.

## Tools

`query`, `read`, `create`, `update`, `append`, `delete` (soft).

A skill encourages agents to take notes and to search them before assuming that
they do not know something.

## Reminders

`create` and `update` accept a reminder: either an ISO 8601 datetime, which
notifies once, or a cron pattern, which notifies at every match. Those falling due
while the agent is not running are skipped.

Reminders are delivered as events carrying the contents of the note, on a channel
specific to it: `node:<note_id>`. They are handled in a background session, whose
output is ignored. A skill tells agents to write in the note which channel to notify,
so that this session can reach the user via the `session_send` tool provided by
[@loom/lib-runner](../lib-runner/README.md).

## Search

Searches fuse three rankings via Reciprocal Rank Fusion: lexical (BM25),
verbatim presence of the search phrase and semantic (vector distance).

## Embeddings

Embeddings are computed in the background when notes are created or changed,
with failures retried every minute. Notes without an embedding, and all notes
when the embedding model is unavailable, can still be found lexically.

Embeddings are recomputed at startup if the dimensions of the model change.
When switching to a different model with the same dimensions, clear them
manually: `UPDATE notes SET embedding = NULL`.

## Tests

Tests need a disposable database and are skipped without one:

```sh
LOOM_TEST_POSTGRES_URL=postgres://user:pass@localhost:5432/test npm test
```
