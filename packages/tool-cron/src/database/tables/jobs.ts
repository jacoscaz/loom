
import {
  type DB,
} from "../client.js";

import {
  ensureTrx,
  type GeneratedAlways,
  type Insertable,
  type Selectable,
  type Updateable,
} from "@loom/lib-postgres";

export interface Job {
  id: GeneratedAlways<number>;
  cwd: string;
  /** cron pattern (recurring) or ISO date (one-offs) */
  pattern: string;
  /** whether job is enabled or not */
  enabled: boolean;
  /** command to be run */
  command: string;
}

export type SelectableJob = Selectable<Job>;
export type InsertableJob = Insertable<Job>;
export type UpdateableJob = Updateable<Job>;

interface SelectCronJobsOpts {
  enabled?: boolean;
}

export const selectJobs = async (db: DB, opts: SelectCronJobsOpts): Promise<SelectableJob[]> => {
  return await db.selectFrom('cron_jobs')
    .$if('enabled' in opts, qb => qb.where('enabled', '=', opts.enabled!))
    .selectAll()
    .execute();
};

export const insertJob = async (db: DB, job: Omit<InsertableJob, 'id'>): Promise<SelectableJob> => {
  return await db.insertInto('cron_jobs')
    .values({
      pattern: job.pattern,
      enabled: job.enabled,
      command: job.command,
      cwd: job.cwd,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
};

export const deleteJob = async (db: DB, id: number): Promise<boolean> => {
  return await ensureTrx(db, async (trx) => {
    await trx.deleteFrom('cron_runs')
      .where('job_id', '=', id)
      .execute();
    const { numDeletedRows } = await trx.deleteFrom('cron_jobs')
      .where('id', '=', id)
      .executeTakeFirst();
    return numDeletedRows > 0;
  });
};

export const updateJob = async (db: DB, id: number, patch: Pick<UpdateableJob, 'enabled'>): Promise<SelectableJob> => {
  return await db.updateTable('cron_jobs')
    .where('id', '=', id)
    .set({
      enabled: patch.enabled,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
};
