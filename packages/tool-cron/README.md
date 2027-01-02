# @loom/tool-cron

Tool server for scheduling and running cron jobs.

Jobs are stored in their own Postgres database and are run by an in-process
scheduler. Every run is recorded in `cron_runs` (stdout, stderr, error, exit
status) and, once finished, an event is delivered to a background session on
the `cron:<job_id>:<run_id>` channel.

## Tools

- `cron_add` — creates a job from a cron pattern (e.g. `0 9 * * 1`) or a
  one-off ISO 8601 datetime (e.g. `2026-12-31T09:00:00Z`), plus the shell
  command to run and an optional `cwd`.
- `cron_list` — lists all jobs, enabled or not.
- `cron_delete` — deletes a job together with its recorded runs.

Jobs that were not run while the process was down are not replayed: on boot,
an armed pattern runs at its next match after `now`.
