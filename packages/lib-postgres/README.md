# @loom/lib-postgres

Shared PostgreSQL client, built on [Kysely]. Used by
[@loom/store-postgres](../store-postgres/README.md) and
[@loom/tool-notes](../tool-notes/README.md).

```ts
import { resolve } from 'node:path';
import { getDB, ensureTrx } from '@loom/lib-postgres';

interface Tables {
  items: { id: string; name: string };
}

const db = await getDB<Tables>({
  hostname, port, database, username, password,
  migrations: resolve(import.meta.dirname, 'migrations'),
  logger,
});

await ensureTrx(db, async (trx) => {
  await trx.insertInto('items').values({ id: '1', name: 'first' }).execute();
});
```

## Migrations

When `migrations` is set, `getDB()` runs any pending [Kysely migrations] found
in that folder before returning. If `schema` is also set, it is created when
missing and tables are created in it.

Packages sharing a schema must each use their own `migrations_table`.

## Transactions

`ensureTrx()` runs a callback in a transaction, reusing the current one if there
is one already. `ensureNoTrx()` throws when called within a transaction.

[Kysely]: https://kysely.dev
[Kysely migrations]: https://kysely.dev/docs/migrations
