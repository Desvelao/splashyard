import { afterEach, describe, expect, it } from 'vitest';
import { PgStore } from '../../server/accounts/PgStore';

const databaseUrl = process.env.TEST_DATABASE_URL;

/** Only "docker compose run --rm test" has a database. */
describe.skipIf(!databaseUrl)('PostgreSQL', () => {
  let store: PgStore;
  afterEach(() => store.close());

  it('ending a connection during a transaction fails that request, not the server', async () => {
    store = new PgStore(databaseUrl!);
    await store.prepare();
    const crashes: unknown[] = [];
    const note = (error: unknown): void => void crashes.push(error);
    process.on('uncaughtException', note);
    const { connected } = store as unknown as {
      connected(work: (client: { query(text: string): Promise<{ rows: Array<{ pid: number }> }> }) => Promise<void>): Promise<void>;
    };
    const work = connected.call(store, async (client) => {
      const { rows } = await client.query('SELECT pg_backend_pid() AS pid');
      await store.pool.query('SELECT pg_terminate_backend($1)', [rows[0]!.pid]);
      // The connection reports its end while no query is waiting.
      await new Promise((resolve) => setTimeout(resolve, 200));
      await client.query('SELECT 1');
    });
    await expect(work).rejects.toThrow();
    process.off('uncaughtException', note);
    expect(crashes).toEqual([]);
    // The pool goes on with another one.
    await expect(store.ping()).resolves.toBeUndefined();
  });
});
