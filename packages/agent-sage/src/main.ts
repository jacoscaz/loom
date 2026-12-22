#!/usr/bin/env node

import { AgentRunner } from '@loom/lib-runner';
import { completionModel, embeddingModel } from '@loom/lib-models';
import { TelegramToolServer } from '@loom/tool-telegram';
import { ShellToolServer } from '@loom/tool-shell';
import { TimeToolServer } from '@loom/tool-time';
import { FileToolServer } from '@loom/tool-file';

import pinetto from 'pinetto';

import { getEnv } from './env.js';
import { prompts } from './prompts.js';
import { PostgresStore } from '@loom/store-postgres';
import { NotesToolServer } from '@loom/tool-notes';

// ============================================================================
//                               Env and logger
// ============================================================================

const env = getEnv();

const logger = pinetto({ level: env.LOG_LEVEL });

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
  hostname: env.POSTGRES_HOSTNAME,
  port: env.POSTGRES_PORT,
  database: env.POSTGRES_STORE_DATABASE,
  username: env.POSTGRES_USERNAME,
  password: env.POSTGRES_PASSWORD,
  schema: env.POSTGRES_SCHEMA,
  logger,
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
await runner.tools.addLocalServer(telegram);

const shell = new ShellToolServer();
await runner.tools.addLocalServer(shell);

const time = new TimeToolServer();
await runner.tools.addLocalServer(time);

const file = new FileToolServer();
await runner.tools.addLocalServer(file);

const notes = new NotesToolServer({
  embedding_model,
  postgres: {
    hostname: env.POSTGRES_HOSTNAME,
    port: env.POSTGRES_PORT,
    database: env.POSTGRES_NOTES_DATABASE,
    username: env.POSTGRES_USERNAME,
    password: env.POSTGRES_PASSWORD,
    // schema: env.POSTGRES_SCHEMA,
  },
  logger,
});
await runner.tools.addLocalServer(notes);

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
