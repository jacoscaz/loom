
import { LocalToolServer } from "@loom/lib-tools";
import { readFile, writeFile } from 'fs/promises';
import { existsSync } from 'fs';


const EDIT_NAME = 'edit';

const EDIT_DESC = `
Applies a targeted edit to a file by finding and replacing text. Finds the
specified pattern in the file and replaces it with the replacement text. The
pattern must match exactly (including whitespace) and must be unique in the
file.

Usage:
{ "path": "file.ts", "pattern": "old text", "replacement": "new text" }

The pattern must be unique - if it appears multiple times, the edit will fail
with a count of occurrences, asking you to be more specific.
`.trim();

interface EditParams {
  path: string;
  pattern: string;
  replacement: string;
}

export const registerEdit = (server: LocalToolServer) => {
  server.addTool<EditParams>(EDIT_NAME, EDIT_DESC, async ({ path, pattern, replacement }) => {

    // Handle file creation case
    if (!existsSync(path)) {
      throw new Error(`File ${path} does not exist. Use the write tool to create it.`);
    }

    const content = await readFile(path, 'utf-8');

    // Count occurrences
    let count = 0;
    let searchPos = 0;
    while (true) {
      const pos = content.indexOf(pattern, searchPos);
      if (pos === -1) break;
      count++;
      searchPos = pos + 1;
    }

    if (count === 0) {
      throw new Error(`Pattern not found in ${path}. Make sure the pattern matches exactly (including whitespace and newlines).`);
    }

    if (count > 1) {
      throw new Error(`Pattern appears ${count} times in ${path}. Please make the pattern more specific so it matches exactly once.`);
    }

    // Single occurrence - perform replacement
    // Passed as a function so that sequences such as $& and $$ are not expanded.
    const newContent = content.replace(pattern, () => replacement);
    await writeFile(path, newContent, 'utf-8');

    return [{ type: 'data', mime: 'text/plain', data: `Replaced pattern in ${path}` }];

  });
};
