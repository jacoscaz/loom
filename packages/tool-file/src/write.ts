
import { LocalToolServer } from "@loom/lib-tools";
import { writeFile } from 'fs/promises';

const WRITE_NAME = 'write';

const WRITE_DESC = `
Write the provided content to the specified file. If the file does not exist,
it will be created. Note that this tool will overwrite the file if it already
exists.
`.trim();

interface WriteParams {
  path: string;
  content: string;
}

export const registerWrite = (server: LocalToolServer) => {
  server.addTool<WriteParams>(WRITE_NAME, WRITE_DESC, async ({ path, content }) => {
    await writeFile(path, content, 'utf-8');
    return [{ type: 'data', mime: 'text/plain', data: `Wrote ${content.length} characters to ${path}` }];
  });
};
