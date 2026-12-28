
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';

const pidIsAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err: any) {
    // EPERM: the process exists but belongs to another user — alive.
    return err?.code === 'EPERM';
  }
};

export interface PidFileAcquisition {
  /** Whether the pid file was successfully acquired. */
  acquired: boolean;
  /** Path of the pid file. */
  path: string;
  /** Present when not acquired: the live pid holding the file. */
  conflict_pid?: number;
  /** Present when a dead-pid or corrupt file was removed before acquiring. */
  reclaimed?: { pid?: number; reason: 'dead-pid' | 'corrupt' };
}

export const acquirePidFile = (path: string): PidFileAcquisition => {
  if (existsSync(path)) {
    let recorded: number | undefined;
    try {
      recorded = parseInt(readFileSync(path, 'utf8').trim(), 10);
    } catch {
      // Corrupt or unreadable — handled below.
    }
    if (recorded !== undefined && Number.isInteger(recorded) && recorded > 0 && pidIsAlive(recorded)) {
      return { acquired: false, path, conflict_pid: recorded };
    }
    const reclaimed = recorded !== undefined && Number.isInteger(recorded) && recorded > 0
      ? { pid: recorded, reason: 'dead-pid' as const }
      : { reason: 'corrupt' as const };
    unlinkSync(path);
    writeFileSync(path, `${process.pid}\n`);
    return { acquired: true, path, reclaimed };
  }
  writeFileSync(path, `${process.pid}\n`);
  return { acquired: true, path };
};

/**
 * Remove the pid file on shutdown. Only removes it if it still records OUR
 * pid: a crashed instance's delayed shutdown handler must never delete the
 * file of the instance that legitimately reclaimed it.
 */
export const releasePidFile = (path: string): void => {
  try {
    const recorded = parseInt(readFileSync(path, 'utf8').trim(), 10);
    if (recorded === process.pid) {
      unlinkSync(path);
    }
  } catch {
    // Already gone or unreadable — nothing to release.
  }
};
