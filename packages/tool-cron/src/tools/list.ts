
import { type SelectableJob, selectJobs } from "../database/tables/jobs.js";
import { type CronToolServer } from "../server.js";

const LIST_NAME = 'list';

const LIST_DESC = `
Lists cron jobs.
`.trim();

interface ListParams {
}

const formatJobs = (jobs: SelectableJob[]): string => {
  return '|id|pattern|command|enabled|cwd|'
    + '\n|---|---|---|---|---|'
    + '\n' + jobs.map(job => `|${job.id}|${job.pattern}|${job.command}|${job.enabled}|${job.cwd}|`).join('\n')
}

export const registerList = (server: CronToolServer) => {
  server.addTool<ListParams>(LIST_NAME, LIST_DESC, async (params) => {
    const jobs = await selectJobs(server.db, {});
    const data = `# Jobs\n\nShowing ${jobs.length}\n\n${formatJobs(jobs)}`;
    return [{ type: 'data', mime: 'text/plain', data }];
  });
};
