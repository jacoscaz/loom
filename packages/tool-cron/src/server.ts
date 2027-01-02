
import { type Logger } from "pinetto";
import { type DB, getDB, type CronPostgresOpts } from "./database/client.js";
import { formatRunEvent, Scheduler, runChannel } from "./scheduler.js";
import { ToolServer } from "@loom/lib-proto";
import { registerList } from "./tools/list.js";
import { registerAdd } from "./tools/add.js";
import { registerDelete } from "./tools/delete.js";

export interface CronToolServerOpts {
  name: string;
  logger: Logger;
  postgres: CronPostgresOpts;
}

export class CronToolServer extends ToolServer {

  #opts: CronToolServerOpts;
  #db?: Awaited<ReturnType<typeof getDB>>;
  #logger: Logger;
  #scheduler?: Scheduler;

  constructor(opts: CronToolServerOpts) {
    super(opts.name);
    this.#opts = opts;
    this.#logger = opts.logger;
    registerAdd(this);
    registerList(this);
    registerDelete(this);
  }

  override async start(): Promise<void> {
    if (this.#db) return;
    const { postgres } = this.#opts;
    const db = await getDB({ ...postgres, logger: this.#logger });
    this.#db = db;
    this.#scheduler = new Scheduler({
      db,
      logger: this.#logger,
      onRunEnd: async (job, run) => {
        await this.sendAsyncToolServerMessage(formatRunEvent(job, run), {
          tool_server: this.name,
          channel_id: runChannel(job.id, run.id),
          session_type: 'background',
          description: `Run #${run.id} of cron job #${job.id}`,
        });
      },
    });
    this.#scheduler.reload();
  }

  override async stop(): Promise<void> {
    const db = this.#db;
    this.#scheduler?.stop();
    this.#scheduler = undefined;
    this.#db = undefined;
    await db?.destroy();
  }

  /**
   * Cron run sessions are background and non-interactive: nobody is around
   * to read the agent's messages, so there is no sink to deliver them to.
   * Message flow is one-way here (cron run event -> session), not a chat.
   * However, the agent might think and talk to itself in the process of
   * handling the run event and thus we must override this method to prevent
   * the default behavior (which would be to throw an exception due to a
   * message being potentially ignored by mistake).
   */
  override async receiveAsyncAgentMessage(): Promise<void> {
    // intentionally ignored
  }

  /** @internal */
  get db(): DB {
    if (!this.#db) throw new Error('cron server not started');
    return this.#db;
  }

  /**
   * To be called after creating, changing or deleting a job: reloads the
   * job schedules in the background.
   *
   * @internal
   */
  reloadSchedule(): void {
    this.#scheduler?.reload();
  }


}
