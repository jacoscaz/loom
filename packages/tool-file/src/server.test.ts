
import { afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileToolServer } from './server.js';

describe('FileToolServer', () => {

  const server = new FileToolServer();
  let dir: string;
  let path: string;

  const call = async (name: string, params: object) => {
    const [block] = await server.callTool(name, { path, ...params }, { session_id: 's1' });
    return block!.data;
  };

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'loom-tool-file-'));
    path = join(dir, 'file.txt');
    await writeFile(path, 'one\ntwo\nthree\nfour');
  });

  afterEach(async () => {
    await rm(dir, { recursive: true });
  });

  test('read starts from the line given as line_offset', async () => {
    assert.strictEqual(await call('read', { line_offset: 2, line_limit: 2 }), 'two\nthree');
    assert.strictEqual(await call('read', { line_offset: 1, line_limit: 1 }), 'one');
    assert.strictEqual(await call('read', { line_limit: 1 }), 'one');
  });

  test('edit writes the replacement literally', async () => {
    const replacement = "$$5 $& $` $'";
    await call('edit', { pattern: 'two', replacement });
    assert.strictEqual(await readFile(path, 'utf-8'), `one\n${replacement}\nthree\nfour`);
  });

});
