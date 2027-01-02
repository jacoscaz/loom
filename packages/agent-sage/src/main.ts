#!/usr/bin/env node

import { AgentRunner } from '@loom/lib-runner';
import { PostgresOpts } from '@loom/lib-postgres';
import { completionModel, embeddingModel } from '@loom/lib-models';
import { TelegramToolServer } from '@loom/tool-telegram';
import { ShellToolServer } from '@loom/tool-shell';
import { TimeToolServer } from '@loom/tool-time';
import { FileToolServer } from '@loom/tool-file';
import { CronToolServer } from '@loom/tool-cron';

import pinetto from 'pinetto';

import { getEnv } from './env.js';
import { prompts } from './prompts.js';
import { PostgresStore } from '@loom/store-postgres';
import { NotesToolServer } from '@loom/tool-notes';

// ============================================================================
//                        Env, logger, shared DB config
// ============================================================================

const env = getEnv();

const logger = pinetto({ level: env.LOG_LEVEL });

const postgres_opts: Omit<PostgresOpts, 'database'> = {
  hostname: env.POSTGRES_HOSTNAME,
  port: env.POSTGRES_PORT,
  username: env.POSTGRES_USERNAME,
  password: env.POSTGRES_PASSWORD,
  schema: env.POSTGRES_SCHEMA,
  logger,
};

// ============================================================================
//                                  Models
// ============================================================================

const completion_model = completionModel('tensorx', {
  model: 'deepseek/deepseek-v4.1-flash-1214',
  // model: 'z-ai/glm-5.3-flash',
  api_key: env.TENSORX_API_KEY,
  max_output_size: 20_000,
  max_context_size: 200_000,
  // Stall timeout: re-armed on every stream chunk.
  timeout: 60_000,
});

const embedding_model = embeddingModel('openai', {
  model: 'qwen/qwen3-embedding-8b',
  api_key: env.TENSORX_API_KEY,
  base_url: 'https://api.tensorx.ai/v1',
  dimensions: 1536,
});

// ============================================================================
//                                   Store
// ============================================================================

const store = new PostgresStore({
  ...postgres_opts,
  database: env.POSTGRES_STORE_DATABASE,
}, logger);

await store.open();

// ============================================================================
//                                  Runner
// ============================================================================

const runner = new AgentRunner({
  name: 'Sage',
  completion_model,
  store,
  prompts,
  log_level: env.LOG_LEVEL,
});

runner.logger.info('PID %s', process.pid);
process.title = `loom:${runner.name}`;

// ============================================================================
//                                    Tools
// ============================================================================

const allowed_user_ids = env.TELEGRAM_ALLOWED_USER_IDS
  .trim().split(',').map(id => Number(id.trim()));

const telegram = new TelegramToolServer({
  api_token: env.TELEGRAM_API_TOKEN,
  allowed_user_ids,
  poll_timeout_seconds: 30,
  logger: runner.logger.child('[tools:telegram]'),
});
await runner.addToolServer(telegram);

const shell = new ShellToolServer();
await runner.addToolServer(shell);

const time = new TimeToolServer();
await runner.addToolServer(time);

const file = new FileToolServer();
await runner.addToolServer(file);

const notes = new NotesToolServer({
  embedding_model,
  postgres: {
    ...postgres_opts,
    database: env.POSTGRES_NOTES_DATABASE,
  },
  logger,
});
await runner.addToolServer(notes);

const cron = new CronToolServer({
  name: 'cron',
  postgres: {
    ...postgres_opts,
    database: env.POSTGRES_CRON_DATABASE,
  },
  logger: logger.child(`[@loom/tool-cron]`),
})
await runner.addToolServer(cron);

// ============================================================================
//                                    Init
// ============================================================================

await runner.init();

// ============================================================================
//                                Signal handlers
// ============================================================================

const onSignal = async (signal: NodeJS.Signals) => {
  switch (signal) {
    case 'SIGTERM':
    case 'SIGINT':
      await runner.stop();
      await store.close();
      break;
  }
};

process.on('SIGTERM', onSignal);
process.on('SIGINT', onSignal);
