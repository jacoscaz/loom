# @loom/store-memory

In-memory implementation of the `Store` interface defined in
[@loom/lib-proto](../lib-proto/README.md).

Sessions and messages are lost when the store is closed or the process exits.
Use [@loom/store-postgres](../store-postgres/README.md) to persist them.

## Usage

```ts
import { MemoryStore } from '@loom/store-memory';

const store = new MemoryStore();
await store.open();
```
