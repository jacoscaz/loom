
import { isUtf8 } from "node:buffer";
import { LocalToolServer } from "@loom/lib-tools";
import { sanitizeForJsonb, sniffContentType } from "@loom/lib-utils";
import { readFile } from "fs/promises";

const READ_NAME = 'read';

const READ_DESC = `
Reads a text file.

If both line- and char-based offsets/limits are provided, the line-based ones
are applied first. line_offset is the number of the first line to read, starting
from 1. char_offset is the number of characters to skip.

WARNING: this tool does not enforce limits on the number of tokens that text
files may contribute to your context. ALWAYS employ token economy principles
when using it.

Usage:

// Read the first 10 lines of a file starting from line 132
{ "path": "file.ts", "line_limit": 10, "line_offset": 132 }

// Read the entirety of a text file
{ "path": "file.ts" }
`.trim();

interface ReadParams {
  path: string;
  char_limit?: number;
  char_offset?: number;
  line_limit?: number;
  line_offset?: number;
}

export const registerRead = (server: LocalToolServer) => {
  server.addTool<ReadParams>(READ_NAME, READ_DESC, async ({ path, char_limit, char_offset, line_limit, line_offset }) => {
    // Content negotiation: sniff before decoding. Images are returned as
    // visual blocks (sharp-normalized); unknown binaries are rejected with
    // a clean error rather than silently decoded into invalid UTF-8 whose
    // \u0000 bytes would wedge Postgres jsonb persistence.
    const head_buffer = await readFile(path).then((b) => b.subarray(0, 2048));
    const kind = sniffContentType(head_buffer);
    if (kind !== 'text') {
      throw new Error(`${path} appears to be a non-text file.`);
    }
    const file_bytes = await readFile(path);
    if (!isUtf8(file_bytes)) {
      throw new Error(
        `${path} is not valid UTF-8 text. Sniffed as text-like but bytes fail UTF-8 decoding; ` +
        `convert or transcode the file before reading.`,
      );
    }
    let content: string | string[] = file_bytes.toString('utf-8');
    if (line_offset || line_limit) {
      content = content.split('\n');
      if (line_offset) {
        // Line numbers start from 1, as in the output of grep -n.
        content = content.slice(line_offset > 0 ? line_offset - 1 : line_offset);
      }
      if (line_limit) {
        content = content.slice(0, line_limit);
      }
      content = content.join('\n');
    }
    if (char_offset) {
      content = content.slice(char_offset);
    }
    if (char_limit) {
      content = content.slice(0, char_limit);
    }
    return [{ type: 'data', mime: 'text/plain', data: sanitizeForJsonb(content) }];
  });
};
