
import {
  exec,
  type ExecException,
  type ExecOptionsWithStringEncoding,
} from "node:child_process";

export type ExecPromisifiedResult = [
  err: ExecException | null,
  stdout: string,
  stderr: string,
  pid: number | undefined,
]

/**
 * Promise-based wrapper around Node's callback-based `child_process.exec`.
 */
export const execPromisified = async (command: string, options: ExecOptionsWithStringEncoding): Promise<ExecPromisifiedResult> => {
  return new Promise((resolve) => {
    const child = exec(command, options, (err, stdout, stderr) => {
      resolve([err, stdout, stderr, child.pid]);
    });
  });
};
