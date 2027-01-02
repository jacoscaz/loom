
import { deleteJob } from "../database/tables/jobs.js";
import { type CronToolServer } from "../server.js";

const DELETE_NAME = 'delete';

const DELETE_DESC = `Deletes a cron job.`;

interface DeleteCronJobParams {
  id: number;
}

export const registerDelete = (server: CronToolServer) => {
  server.addTool<DeleteCronJobParams>(DELETE_NAME, DELETE_DESC, async ({ id }) => {
    if (!await deleteJob(server.db, id)) {
      throw new Error(`Job #${id} not found`);
    }
    server.reloadSchedule();
    return [{ type: 'data', mime: 'text/plain', data: `Job #${id} deleted` }];
  });
};
