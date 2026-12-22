
import { type LocalToolServer } from "@loom/lib-tools";

const WORKING_WITH_FILES_NAME = 'working with files';

const WORKING_WITH_FILES_DESC = `Everything you read stays in your context and is sent again at every step: read only what you need.

When reading:
- locate first, read later: use shell commands such as grep -rn to search, find to list and wc -c to check sizes
- read only the relevant section of large files, using offsets and limits
- read several files, or parts of them, with a single shell command (e.g. head -n 50 a.ts b.ts) rather than one file_read call each
- file_read only supports UTF-8 text: convert other formats first (e.g. pdftotext for PDFs), then filter the resulting text

When writing:
- change existing files with file_edit, keeping the pattern just long enough to be unique
- use file_write only for new files and complete rewrites`;

export const registerSkills = (server: LocalToolServer) => {
  server.addSkill(WORKING_WITH_FILES_NAME, WORKING_WITH_FILES_DESC);
};
