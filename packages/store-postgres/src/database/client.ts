
import type { Tables } from './tables.js';

import { resolve } from 'node:path';
import { sql, DB as _DB, ensureTrx, ensureNoTrx, getDB as _getDB, PostgresOpts as _PostgresOpts } from '@loom/lib-postgres';

export { sql, ensureTrx, ensureNoTrx };

export type DB = _DB<Tables>;

/** Connection options; migrations are managed by this package. */
export type PostgresOpts = Omit<_PostgresOpts, 'extensions_schema' | 'migrations' | 'migrations_table'>;

// Uses Kysely's default bookkeeping table, as existing databases do.
export const getDB = (opts: PostgresOpts) => _getDB<Tables>({
  ...opts,
  migrations: resolve(import.meta.dirname, 'migrations'),
});
