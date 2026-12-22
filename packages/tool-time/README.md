# @loom/tool-time

Time tool server: tells the current time.

```ts
import { TimeToolServer } from '@loom/tool-time';

await runner.tools.addLocalServer(new TimeToolServer());
```

## Tools

- `get` returns the current date and time in GMT, followed by the time in the
  local time zone.
