
import { type ExecException } from "node:child_process";
import { Cron } from "croner";
import { type Logger } from "pinetto";
import { type ToolEventMessage } from "@loom/lib-proto";
import { errToString, execPromisified } from "@loom/lib-utils";
import { type DB } from "./database/client.js";
import { type SelectableRun, insertRun, updateRun } from "./database/tables/runs.js";
import { type SelectableJob, selectJobs, updateJob } from "./database/tables/jobs.js";

export const runChannel = (job_id: number, run_id: number): string => `cron:${job_id}:${run_id}`;

export const validatePattern = (pattern: string): void => {
  const result = Cron.validate(pattern);
  if (!result.valid) {
    throw new Error(`Invalid pattern ${JSON.stringify(pattern)}: ${result.message ?? 'not an ISO 8601 datetime nor a cron pattern'}`);
  }
};

/**
 * Extracts the exit status of a finished command. `err.code` is a number when
 * the process exited with a status, but a signal name or an error code (e.g.
 * 'ENOENT', 'ETIMEDOUT') when it was killed or never started; in the latter
 * cases there is no exit status to report.
 */
const exitStatus = (err: ExecException | null): number | null => {
  if (!err) return 0;
  return typeof err.code === 'number' ? err.code : null;
};

export const formatRunEvent = (job: SelectableJob, run: SelectableRun): ToolEventMessage => ({
  role: 'tool_event',
  // Events have no session of their own: channel_id addresses them.
  // session_id: '',
  channel_id: runChannel(run.job_id, run.id),
  blocks: [{
    type: 'data',
    mime: 'text/plain',
    data: `Finished run ${run.id} of cron job ${job.id}: ${job.command}`,
  }],
});

export interface SchedulerOpts {
  db: DB;
  logger: Logger;
  onRunEnd: (job: SelectableJob, run: SelectableRun) => void | Promise<void>;
}


export class Scheduler {

  #opts: SchedulerOpts;
  #jobs = new Map<number, Cron<SelectableJob>>();
  #reload = false;
  #loading = false;
  #stopped = false;

  constructor(opts: SchedulerOpts) {
    this.#opts = opts;
  }

  /** Stops all jobs. Enabled jobs are reloaded at the next boot. */
  stop(): void {
    this.#stopped = true;
    if (!this.#loading) {
      this.#clear();
    }
  }

  /**
   * Reloads the enabled jobs from the database.
   *
   * Cron patterns start now, so that matches that came and went before this
   * point (e.g. while the process was down) are not replayed.
   */
  async reload(): Promise<void> {
    if (this.#loading) {
      this.#reload = true;
      return;
    }
    this.#reload = false;
    this.#loading = true;
    const { db, logger } = this.#opts;
    this.#clear();
    try {
      const jobs = await selectJobs(db, { enabled: true });
      for (const job of jobs) {
        this.#arm(job);
      }
    } catch (err) {
      logger.error('failed to load jobs, will retry on the next change: %s', errToString(err));
    } finally {
      this.#loading = false;
      if (this.#stopped) {
        // The scheduler has been stopped while the load was in progress.
        this.#clear();
      } else if (this.#reload) {
        // Jobs have changed while the load was in progress.
        this.#reload = false;
        this.reload();
      }
    }
  }

  /**
   * Arms one job. A cron pattern runs at its next match after `now`. A one-off
   * ISO 8601 datetime that already passed arms nothing: croner has no run left
   * for it.
   */
  #arm(job: SelectableJob): void {
    const opts = { startAt: new Date(), protect: true, context: job };
    const cron = new Cron<SelectableJob>(job.pattern, opts, this.#fire);
    if (cron.nextRun() === null) {
      cron.stop();
      return;
    }
    this.#jobs.set(job.id, cron);
    this.#opts.logger.debug(`armed job #%s, pattern %s, command %s`, job.id, job.pattern, job.command);
  }

  #clear(): void {
    for (const job of this.#jobs.values()) {
      job.stop();
    }
    this.#jobs.clear();
  }

  /**
   * Runs the command and records the outcome. Failed runs are not retried:
   * cron patterns run again at their next match. Runs are protected from
   * overlapping: a match that comes while the previous run is still in
   * progress is skipped and leaves no trace in `cron_runs`.
   */
  #fire = async (cron: Cron<SelectableJob>, job: SelectableJob): Promise<void> => {
    let run = await insertRun(this.#opts.db, {
      job_id: job.id,
      started_at: new Date(),
    });
    const [err, stdout, stderr] = await execPromisified(job.command, { cwd: job.cwd });
    run = await updateRun(this.#opts.db, run.id, {
      finished_at: new Date(),
      stdout,
      stderr,
      error: err ? errToString(err) : null,
      exit_status: exitStatus(err),
    });
    await Promise.resolve(this.#opts.onRunEnd(job, run)).catch(() => { });
    this.#opts.logger.debug(`finished run #%s of job #%s, command %s, exit status %s`, run.id, job.id, job.command, run.exit_status);
    if (!cron.nextRun()) {
      cron.stop();
      this.#jobs.delete(job.id);
      await updateJob(this.#opts.db, job.id, { enabled: false });
    }
  }

}
