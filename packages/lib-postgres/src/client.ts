
import { IsolationLevel, Kysely, sql, Transaction } from 'kysely';
import { PostgresJSDialect } from 'kysely-postgres-js';
import postgres from 'postgres';
import { decodeJson, encodeJson } from './json.js';
import { migrateToLatest } from './migrator.js';
import { type Logger } from 'pinetto';

export { sql, Kysely, Transaction };

export type DB<Tables> = Kysely<Tables> | Transaction<Tables>;

/** Connection options for the Postgres database holding the history. */
export interface PostgresOpts {
  database: string;
  username?: string;
  password?: string;
  hostname?: string;
  port?: number;
  schema?: string;
  /**
   * Schema holding shared extensions (e.g. pgvector), searched after
   * `schema` so that their types and operators can be resolved.
   */
  extensions_schema?: string;
  logger: Logger;
  /** Absolute path to the folder holding the compiled migrations, if any. */
  migrations?: string;
  /** Migration bookkeeping table, see MigrateOpts. */
  migrations_table?: string;
}

export const getDB = async <Tables>(opts: PostgresOpts): Promise<Kysely<Tables>> => {
  const search_path = [opts.schema, opts.extensions_schema].filter(Boolean).join(',');
  const dialect_client = postgres({
    database: opts.database,
    username: opts.username,
    password: opts.password,
    hostname: opts.hostname,
    port: opts.port,
    // Unqualified table names (ours and Kysely's migration bookkeeping)
    // resolve to the configured schema. See migrateToLatest().
    connection: opts.schema ? { search_path } : {},
    onnotice: () => {},
    types: {
      timestamp: {
        to: 1114,
        from: [1114],
        serialize: (v: string) => v,
        parse: (v: string) => v,
      },
      timestamptz: {
        to: 1184,
        from: [1184],
        serialize: (v: Date) => v.toISOString(),
        parse: (v: string) => new Date(v),
      },
      jsonb: {
        to: 3802,
        from: [3802],
        serialize: (v: any) => encodeJson(v),
        parse: (v: string) => decodeJson(v),
      },
      json: {
        to: 114,
        from: [114],
        serialize: (v: any) => encodeJson(v),
        parse: (v: string) => decodeJson(v),
      },
      bigint: {
        to: 20,
        from: [20],
        serialize: (v: number) => {
          if (v < Number.MIN_SAFE_INTEGER || v > Number.MAX_SAFE_INTEGER) {
            throw new Error(`Value ${v} out of range for the number type`);
          }
          return v.toString();
        },
        parse: (v: string) => {
          const raw = BigInt(v);
          if (raw < Number.MIN_SAFE_INTEGER || raw > Number.MAX_SAFE_INTEGER) {
            throw new Error(`Value ${v} out of range for the number type`);
          }
          return Number(raw);
        },
      },
    },
  });
  const pg = new Kysely<Tables>({
    dialect: new PostgresJSDialect({
      postgres: dialect_client,
    }),
  });
  if (opts.migrations) {
    await migrateToLatest(pg, opts.logger, {
      folder: opts.migrations,
      schema: opts.schema,
      table: opts.migrations_table,
    });
  }
  return pg;
};

export const isTrx = <Tables>(db: DB<Tables>): db is Transaction<Tables> => {
  return db instanceof Transaction;
};

export const ensureNoTrx = <Tables>(db: DB<Tables>): Kysely<Tables> => {
  if (isTrx(db)) {
    throw new Error('transaction');
  }
  return db;
};

export const ensureTrx = async <Tables, Return>(db: DB<Tables>, callback: (trx: Transaction<Tables>) => Promise<Return>, isolationLevel?: IsolationLevel): Promise<Return> => {
  if (isTrx(db)) {
    return await callback(db);
  }
  let trx = db.transaction();
  if (isolationLevel) {
    trx = trx.setIsolationLevel(isolationLevel);
  }
  return await trx.execute(callback);
};
