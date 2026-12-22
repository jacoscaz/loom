
import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert';
import { AbstractEmbeddingModel, type EmbeddingResult } from '@loom/lib-models';
import { type Logger } from 'pinetto';
import { type NotesPostgresOpts, sql } from './database/client.js';
import { NotesToolServer } from './server.js';

const url = process.env['LOOM_TEST_POSTGRES_URL'];

const logger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} } as unknown as Logger;

const waitUntil = async (fn: () => Promise<boolean>, timeout_ms = 5_000) => {
  const deadline = Date.now() + timeout_ms;
  while (!await fn()) {
    if (Date.now() > deadline) throw new Error(`condition not met within ${timeout_ms}ms`);
    await new Promise(resolve => setTimeout(resolve, 10));
  }
};

/** One dimension per topic, so that synonyms are close to each other. */
const TOPICS = [/\b(cat|feline|kitten)s?\b/gi, /\b(car|automobile|vehicle)s?\b/gi, /\b(rain|storm)s?\b/gi];

class FakeEmbeddingModel extends AbstractEmbeddingModel {
  down = false;
  /** When set, embeddings are withheld until it resolves. */
  gate?: Promise<void>;
  embedded: string[] = [];
  async embed(text: string): Promise<EmbeddingResult> {
    await this.gate;
    if (this.down || text.includes('POISON')) throw new Error('cannot embed');
    this.embedded.push(text);
    const embedding = Array.from({ length: this.dimensions }, (_, i) => {
      return 0.01 + (TOPICS[i] ? (text.match(TOPICS[i]!) ?? []).length : 0);
    });
    return { embedding, tokens: 1 };
  }
  async embedBatch(texts: string[]): Promise<EmbeddingResult[]> {
    return await Promise.all(texts.map(t => this.embed(t)));
  }
}

describe('NotesToolServer', { skip: url ? false : 'LOOM_TEST_POSTGRES_URL not set' }, () => {

  const schema = `notes_test_${process.pid}`;
  let postgres: NotesPostgresOpts;
  let model: FakeEmbeddingModel;
  let server: NotesToolServer;

  const makeServer = (dimensions = 3) => {
    model = new FakeEmbeddingModel({ dimensions });
    return new NotesToolServer({ embedding_model: model, postgres, logger, embed_interval_ms: 50 });
  };

  const call = async (name: string, params: any): Promise<string> => {
    const [block] = await server.callTool(name, params, { session_id: 'test' });
    return block!.data as string;
  };

  const create = async (title: string, content: string): Promise<number> => {
    return Number((await call('create', { title, content })).match(/#(\d+)/)![1]);
  };

  const query = async (params: any): Promise<number[]> => {
    return [...(await call('query', params)).matchAll(/^## Note #(\d+)/gm)].map(m => Number(m[1]));
  };

  const pending = async (): Promise<number> => {
    const { rows } = await sql<{ n: number }>`SELECT count(*) AS n FROM notes WHERE embedding IS NULL`.execute(server.db);
    return rows[0]!.n;
  };

  const settled = () => waitUntil(async () => await pending() === 0);

  before(async () => {
    const { hostname, port, pathname, username, password } = new URL(url!);
    postgres = { hostname, port: Number(port || 5432), database: pathname.slice(1), username, password, schema };
    server = makeServer();
    await server.start();
  });

  beforeEach(async () => {
    model.down = false;
    model.gate = undefined;
    await sql`TRUNCATE notes`.execute(server.db);
    model.embedded = [];
  });

  after(async () => {
    await sql`DROP SCHEMA ${sql.id(schema)} CASCADE`.execute(server.db);
    await server.stop();
  });

  test('creates, reads, updates, appends to and deletes notes', async () => {
    const id = await create('Title', 'Body');
    assert.match(await call('read', { id }), /Title[\s\S]*Body$/);
    await call('update', { id, title: 'New title' });
    await call('append', { id, content: "it's more" });
    assert.match(await call('read', { id }), /New title[\s\S]*Body\n\nit's more$/);
    await call('delete', { id });
    assert.deepStrictEqual(await query({}), []);
    for (const name of ['read', 'update', 'append', 'delete']) {
      assert.match(await call(name, { id, title: 'x', content: 'x' }), /not found/);
    }
  });

  test('lists, filters and paginates', async () => {
    const a = await create('a', '100% sure');
    const b = await create('b', '100 percent');
    const c = await create('c', 'nothing');
    assert.deepStrictEqual(await query({}), [a, b, c]);
    assert.deepStrictEqual(await query({ order_dir: 'desc', limit: 1, offset: 1 }), [b]);
    assert.deepStrictEqual(await query({ match: '100%' }), [a]);
    assert.deepStrictEqual(await query({ to: '2000-01-01' }), []);
    assert.match(await call('query', { from: 'yesterday' }), /Invalid from/);
    assert.match(await call('query', { limit: -1 }), /Invalid limit/);
  });

  test('finds notes semantically, lexically and by title', async () => {
    const cat = await create('Pets', 'The kitten sleeps');
    const car = await create('Garage', "The automobile's brakes squeak");
    await settled();
    assert.strictEqual((await query({ search: 'feline' }))[0], cat);
    assert.strictEqual((await query({ search: 'vehicle' }))[0], car);
    assert.strictEqual((await query({ search: "automobile's squeaking" }))[0], car);
    assert.strictEqual((await query({ search: 'garage' }))[0], car);
  });

  test('ranks verbatim matches first', async () => {
    const origin = await create('x', 'We coined purple hamster today');
    const quote = await create('y', 'purple hamster purple hamster');
    await create('z', 'hamster hamster hamster');
    await settled();
    assert.deepStrictEqual(new Set((await query({ search: 'purple hamster' })).slice(0, 2)), new Set([origin, quote]));
  });

  test('paginates search results without gaps or overlaps', async () => {
    for (let i = 0; i < 12; i++) await create(`n${i}`, `cat number ${i}`);
    await settled();
    const all = await query({ search: 'cat', limit: 12 });
    const pages = [];
    for (let offset = 0; offset < 12; offset += 5) pages.push(...await query({ search: 'cat', limit: 5, offset }));
    assert.strictEqual(new Set(all).size, 12);
    assert.deepStrictEqual(pages, all);
  });

  test('ignores deleted notes that match better', async () => {
    for (let i = 0; i < 60; i++) await call('delete', { id: await create('cat', 'cat cat cat') });
    const id = await create('other', 'some long text that happens to mention a cat only once');
    assert.deepStrictEqual(await query({ search: 'cat', limit: 1 }), [id]);
  });

  test('falls back to lexical search and catches up when the model recovers', async () => {
    model.down = true;
    const id = await create('Pets', 'The kitten sleeps');
    assert.deepStrictEqual(await query({ search: 'kitten' }), [id]);
    assert.deepStrictEqual(await query({ search: 'feline' }), []);
    model.down = false;
    await settled();
    assert.deepStrictEqual(await query({ search: 'feline' }), [id]);
  });

  test('a note that cannot be embedded does not hold back the others', async () => {
    model.down = true;
    await create('bad', 'POISON');
    for (let i = 0; i < 25; i++) await create('good', `cat ${i}`);
    model.down = false;
    await waitUntil(async () => await pending() === 1);
  });

  test('re-embeds changed notes, even if changed while being embedded', async () => {
    let open = () => {};
    model.gate = new Promise(resolve => { open = resolve; });
    const id = await create('Pets', 'cat');
    await new Promise(resolve => setTimeout(resolve, 100));
    await call('update', { id, content: 'car' });
    open();
    await settled();
    assert.ok(model.embedded.includes('Pets\n\ncat'));
    const { rows } = await sql<{ embedding: string }>`SELECT embedding FROM notes`.execute(server.db);
    assert.strictEqual(rows[0]!.embedding, '[0.01,1.01,0.01]');
  });

  test('keeps embeddings across restarts, recomputes them if dimensions change', async () => {
    await create('Pets', 'cat');
    await settled();
    await server.stop();
    server = makeServer(3);
    await server.start();
    assert.strictEqual(await pending(), 0);
    assert.deepStrictEqual(model.embedded, []);
    await server.stop();
    server = makeServer(4);
    await server.start();
    await settled();
    assert.deepStrictEqual(model.embedded, ['Pets\n\ncat']);
  });

});
