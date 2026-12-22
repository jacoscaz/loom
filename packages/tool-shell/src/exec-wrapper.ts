
import { exec, type ExecException, type ExecOptionsWithStringEncoding } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { resolve } from 'node:path';
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { type DataBlock } from "@loom/lib-proto";

const MAX_OUTPUT_LEN = 10_000; // Characters before writing to temp file

const maybeWriteTemp = async (content: string, label: string): Promise<string> => {
  if (content.length <= MAX_OUTPUT_LEN) {
    return content || '--- no output ---';
  }
  const filename = `bash-${label}-${randomUUID()}.txt`;
  const filepath = resolve(tmpdir(), filename);
  await writeFile(filepath, content, 'utf-8');
  return content.slice(0, MAX_OUTPUT_LEN)
    + `\n\n --- Truncated to ${MAX_OUTPUT_LEN} out of ${content.length} chars, full output saved to: ${filepath} . Use the file_read tool to read the full output if necessary. ALWAYS apply token economy principles. ---`;
};

type ExecPromisifiedResult = [
  err: ExecException | null,
  stdout: string,
  stderr: string,
  pid: number | undefined,
]

/**
 * Promise-based wrapper around Node's callback-based `child_process.exec`.
 */
const execPromisified = async (command: string, options: ExecOptionsWithStringEncoding): Promise<ExecPromisifiedResult> => {
  return new Promise((resolve) => {
    const child = exec(command, options, (err, stdout, stderr) => {
      resolve([err, stdout, stderr, child.pid]);
    });
  });
};

export type ExecHelperResult = [
  blocks: DataBlock[],
  pid: number | undefined,
]

/**
 * Promise-based wrapper around Node's callback-based `child_process.exec` that
 * formats results into a `DataBlock[]` result.
 */
export const execHelper = async (command: string, options: ExecOptionsWithStringEncoding): Promise<ExecHelperResult> => {
  const [err, stdout, stderr, pid] = await execPromisified(command, options);
  let output: string[] = [];
  output.push(`Command: ${command}`);
  if (err) {
    const code: string = err.code ? String(err.code) : 'unknown';
    output.push(`Exit code: ${code}`);
  } else {
    output.push(`Exit code: 0`);
  }
  if (stdout) {
    output.push(`Stdout:`);
    output.push(await maybeWriteTemp(stdout, 'stdout'));
  } else {
    output.push(`Stdout: (no stdout)`);
  }
  if (stderr) {
    output.push(`Stderr:`);
    output.push(await maybeWriteTemp(stderr, 'stderr'));
  } else {
    output.push(`Stderr: (no stderr)`);
  }
  return [[{ type: 'data', mime: 'text/plain', data: output.join('\n') }] satisfies DataBlock[], pid];
};
