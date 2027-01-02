
import { readEnv } from "@loom/lib-runner";

export interface Env {
  LOG_LEVEL: 'trace' | 'debug' | 'info' | 'warn' | 'error';
  POSTGRES_PORT: number;
  POSTGRES_SCHEMA?: string;
  POSTGRES_HOSTNAME: string;
  /** Cron job database, used by @loom/tool-cron. */
  POSTGRES_CRON_DATABASE: string;
  /** Sessions database, used by @loom/store-postgres. */
  POSTGRES_STORE_DATABASE: string;
  /** Notes database, used by @loom/tool-notes. */
  POSTGRES_NOTES_DATABASE: string;
  POSTGRES_USERNAME: string;
  POSTGRES_PASSWORD: string;
  TENSORX_API_KEY: string;
  TELEGRAM_API_TOKEN: string;
  TELEGRAM_ALLOWED_USER_IDS: string;
}

export const getEnv = (): Env => readEnv<Env>();
