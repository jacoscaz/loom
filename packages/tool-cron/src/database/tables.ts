
import { type Job } from "./tables/jobs.js";
import { type Run } from "./tables/runs.js";

export interface Tables {
  cron_jobs: Job;
  cron_runs: Run;
}
