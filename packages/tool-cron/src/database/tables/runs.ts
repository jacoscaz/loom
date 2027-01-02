
import {
  type Insertable,
  type Selectable,
  type Updateable,
  type GeneratedAlways,
} from '@loom/lib-postgres';

import {
  type DB,
} from '../client.js';

export interface Run {
  id: GeneratedAlways<number>;
  job_id: number;
  started_at: Date;
  finished_at: Date | null;
  stdout: string | null;
  stderr: string | null;
  error: string | null;
  exit_status: number | null;
}

export type SelectableRun = Selectable<Run>;
export type InsertableRun = Insertable<Run>;
export type UpdateableRun = Updateable<Run>;

export const insertRun = async (db: DB, run: Omit<InsertableRun, 'id'>): Promise<SelectableRun> => {
  return db.insertInto('cron_runs')
    .values({
      job_id: run.job_id,
      started_at: run.started_at,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
};

export const updateRun = async (db: DB, id: number, patch: Pick<UpdateableRun, 'finished_at' | 'stdout' | 'stderr' | 'error' | 'exit_status'>): Promise<SelectableRun> => {
  return db.updateTable('cron_runs')
    .where('id', '=', id)
    .set({
      finished_at: patch.finished_at,
      stdout: patch.stdout,
      stderr: patch.stderr,
      error: patch.error,
      exit_status: patch.exit_status,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
};
