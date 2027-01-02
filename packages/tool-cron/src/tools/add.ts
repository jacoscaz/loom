
import { insertJob } from "../database/tables/jobs.js";
import { validatePattern } from "../scheduler.js";
import { type CronToolServer } from "../server.js";

const ADD_NAME = 'add';

const ADD_DESC = `
Adds a new cron job. A cron job can be set with either an ISO 8601 datetime
(e.g. "2026-12-31T09:00:00Z") or a cron pattern (e.g. "0 9 * * 1" for Mondays
at 9am).
`.trim();

interface AddParams {
  pattern: string;
  command: string;
  /** Working directory for the command; defaults to the process cwd. */
  cwd?: string;
}

export const registerAdd = (server: CronToolServer) => {
  server.addTool<AddParams>(ADD_NAME, ADD_DESC, async ({ pattern, command, cwd }) => {
    validatePattern(pattern);
    if (!cwd) cwd = process.cwd();
    const job = await insertJob(server.db, { pattern, command, cwd, enabled: true });
    server.reloadSchedule();
    return [{ type: 'data', mime: 'text/plain', data: `Job #${job.id} created` }];
  });
};
