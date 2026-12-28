
import path from 'node:path';
import fs from 'node:fs/promises';
import { type Logger } from 'pinetto';
import { Migrator, FileMigrationProvider } from 'kysely/migration';
import { type Kysely, sql } from 'kysely';


export interface MigrateOpts {
  /** Absolute path to the folder holding the compiled migrations. */
  folder: string;
  schema?: string;
  /**
   * Name of Kysely's bookkeeping table. Packages sharing a schema must use
   * different names: Kysely refuses to run when the table lists migrations
   * that are missing from the folder.
   */
  table?: string;
}

/**
 * Brings the database up to date. When `schema` is given it is created if
 * missing; the connection's search_path (see getDB()) makes every
 * unqualified table, including Kysely's migration bookkeeping, live there.
 */
export const migrateToLatest = async (db: Kysely<any>, logger: Logger, opts: MigrateOpts) => {

  const { folder, schema, table } = opts;

  if (schema) {
    await sql`CREATE SCHEMA IF NOT EXISTS ${sql.id(schema)}`.execute(db);
  }

  const migrator = new Migrator({
    db,
    // Without it, Kysely looks for its bookkeeping tables in every schema
    // and skips creating them here when another schema already has them.
    migrationTableSchema: schema,
    ...(table ? { migrationTableName: table, migrationLockTableName: `${table}_lock` } : {}),
    provider: new FileMigrationProvider({
      fs,
      path,
      migrationFolder: folder,
    }),
  });

  const { error, results } = await migrator.migrateToLatest();

  results?.forEach((it) => {
    if (it.status === 'Success') {
      logger.info('migration %s was executed successfully', it.migrationName);
    } else if (it.status === 'Error') {
      logger.error('failed to execute migration %s', it.migrationName);
    }
  });

  if (error) {
    throw error;
  }

};
