import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { Accounts } from '../../server/accounts/Accounts';
import { MemoryStore } from '../../server/accounts/MemoryStore';
import { createGameServer } from '../../server/createServer';
import { Metrics, type MetricsSettings } from '../../server/metrics';
import { APP_ID } from '../../src/app';
import { DEFAULT_WEAPON_RULES } from '../../src/weapons/weaponRules';

const TOKEN = 'a-secret-token-123456';
const PREFIX = APP_ID.replace(/-/g, '_');

describe('metrics', () => {
  let server: Server;
  afterEach(() => void server.close());

  const ask = async (settings: MetricsSettings, init?: RequestInit, store = new MemoryStore()) => {
    server = createServer(new Metrics(settings, store).handler);
    await new Promise<void>((done) => server.listen(0, done));
    return fetch(`http://localhost:${(server.address() as AddressInfo).port}/`, init);
  };

  it('are not there while off', async () => {
    expect((await ask({ enabled: false, token: null })).status).toBe(404);
  });

  it('can be read by everybody without a token', async () => {
    const response = await ask({ enabled: true, token: null });
    expect(response.headers.get('content-type')).toContain('version=0.0.4');
    const text = await response.text();
    for (const line of [`${PREFIX}_database_up 1`, `${PREFIX}_accounts{kind="family"} 0`, `${PREFIX}_profiles 0`, `${PREFIX}_rooms`, `${PREFIX}_players`]) {
      expect(text).toContain(line);
    }
  });

  it.each([
    ['nothing', {}, 401],
    ['another token', { authorization: 'Bearer wrong-token-123456' }, 401],
    ['the token', { authorization: `Bearer ${TOKEN}` }, 200],
  ])('with a token, answer to %s', async (_, headers, status) => {
    expect((await ask({ enabled: true, token: TOKEN }, { headers })).status).toBe(status);
  });

  it('can only be read', async () => {
    expect((await ask({ enabled: true, token: null }, { method: 'POST' })).status).toBe(405);
  });

  it('say when the database does not answer', async () => {
    const store = new MemoryStore();
    store.counts = () => Promise.reject(new Error('gone'));
    const text = await (await ask({ enabled: true, token: null }, undefined, store)).text();
    expect(text).toContain(`${PREFIX}_database_up 0`);
    expect(text).not.toContain(`${PREFIX}_profiles`);
  });
});

describe('the game server', () => {
  it('has the metrics beside the API', async () => {
    const store = new MemoryStore();
    const accounts = new Accounts(store, { accounts: ['family'], signup: 'open', guests: 'all', parentalControls: true, progression: true, lockItems: false, customNames: false, weapons: DEFAULT_WEAPON_RULES });
    const server = createGameServer({ accounts, metrics: new Metrics({ enabled: true, token: null }, store) });
    await server.listen(26_780);
    try {
      const response = await fetch('http://localhost:26780/api/metrics');
      expect(await response.text()).toContain(`${PREFIX}_rooms 0`);
      expect((await fetch('http://localhost:26780/api/health')).status).toBe(200);
    } finally {
      await server.gracefullyShutdown(false);
    }
  });
});
