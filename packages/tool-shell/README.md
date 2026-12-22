# @loom/tool-shell

Shell tool server: runs shell commands.

```ts
import { ShellToolServer } from '@loom/tool-shell';

await runner.tools.addLocalServer(new ShellToolServer());
```

## Tools

- `exec_sync` runs a command and waits for it to complete.
- `exec_async` runs a command in the background and delivers its results as an
  event.

Both return the exit code, stdout and stderr of the command and accept a
`timeout` in seconds, which defaults to 10. Outputs longer than 10,000
characters are truncated and saved in full to a temporary file.

## Security

Commands are not sandboxed: they run with the same permissions as the agent.
Run agents using this package on a dedicated machine.
