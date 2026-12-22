# @loom/store-postgres

PostgreSQL implementation of the `Store` interface defined in
[@loom/lib-proto](../lib-proto/README.md). Sessions and messages survive process
restarts.

```ts
import { PostgresStore } from '@loom/store-postgres';

const store = new PostgresStore({
  hostname, port, database, username, password, schema,
  logger,
}, logger);

await store.open();
```

The database must already exist and is migrated when the store is opened. No
extensions are required. Tables are created in `schema`, if provided.

For a store that does not need a database, see
[@loom/store-memory](../store-memory/README.md).
