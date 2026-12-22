
import type { Tables } from './tables.js';

import { resolve } from 'node:path';
import { sql, DB as _DB, getDB as _getDB, Kysely, PostgresOpts } from '@loom/lib-postgres';

export { sql };

export type DB = _DB<Tables>;

/** Connection options; migrations are managed by this package. */
export type NotesPostgresOpts = Omit<PostgresOpts, 'logger' | 'extensions_schema' | 'migrations' | 'migrations_table'>;

export const getDB = (opts: NotesPostgresOpts & Pick<PostgresOpts, 'logger'>): Promise<Kysely<Tables>> => _getDB<Tables>({
  ...opts,
  extensions_schema: 'public',
  migrations: resolve(import.meta.dirname, 'migrations'),
  migrations_table: 'notes_migration',
});
