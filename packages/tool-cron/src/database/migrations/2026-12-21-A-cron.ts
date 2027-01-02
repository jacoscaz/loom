
import { type Kysely } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {

  await db.schema.createTable('cron_jobs')
    .addColumn('id', 'bigserial', col => col.primaryKey())
    .addColumn('pattern', 'text', col => col.notNull())
    .addColumn('enabled', 'boolean', col => col.notNull().defaultTo(true))
    .addColumn('command', 'text', col => col.notNull())
    .addColumn('cwd', 'text', col => col.notNull())
    .execute();

  await db.schema.createTable('cron_runs')
    .addColumn('id', 'bigserial', col => col.primaryKey())
    .addColumn('job_id', 'bigint', col => col.notNull().references('cron_jobs.id'))
    .addColumn('started_at', 'timestamptz', col => col.notNull())
    .addColumn('finished_at', 'timestamptz', col => col)
    .addColumn('stdout', 'text', col => col)
    .addColumn('stderr', 'text', col => col)
    .addColumn('error', 'text', col => col)
    .addColumn('exit_status', 'integer', col => col)
    .execute();

  await db.schema.createIndex('idx_cron_runs_by_job')
    .on('cron_runs')
    .columns(['job_id'])
    .execute();

}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('cron_runs').execute();
  await db.schema.dropTable('cron_jobs').execute();
}
