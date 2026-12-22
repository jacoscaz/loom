# @loom/tool-file

File tool server: reads, writes and edits text files.

```ts
import { FileToolServer } from '@loom/tool-file';

await runner.tools.addLocalServer(new FileToolServer());
```

## Tools

- `read` returns the contents of a file, optionally limited to a range of lines
  or characters. Only UTF-8 text files are supported.
- `write` creates a file or overwrites an existing one.
- `edit` replaces a piece of text in an existing file. The text must match
  exactly and appear only once.

## Security

Access is not restricted to any folder: agents can read and write any file that
the user running them can.
