import { DEFAULT_WEAPON_RULES } from '../../src/weapons/weaponRules';
import * as dns from 'node:dns/promises';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request, type IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { Accounts } from '../../server/accounts/Accounts';
import { MemoryStore } from '../../server/accounts/MemoryStore';
import { createGameServer } from '../../server/createServer';
import { createFront, type FrontOptions } from '../../server/front';
import { APP_ID } from '../../src/app';
import { NetClient } from '../../src/net/NetClient';
import { PROTOCOL_VERSION } from '../../src/net/protocol';
import { DEFAULT_LOOK } from '../../src/characters/CharacterLook';
import { makeWebsite } from './website';

// As the real one, until a test makes it fail.
vi.mock('node:dns/promises', async (original) => {
  const real = await original<typeof import('node:dns/promises')>();
  return { ...real, lookup: vi.fn(real.lookup) };
});

let port = 27_670;
let address = '';
let folder: string;
let server: ReturnType<typeof createGameServer>;

async function open(options: Partial<FrontOptions> = {}): Promise<void> {
  const front = await createFront({ webDir: makeWebsite(folder), ...options });
  const accounts = new Accounts(new MemoryStore(), { accounts: ['regular'], signup: 'open', guests: 'all', parentalControls: true, progression: true, lockItems: true, customNames: false, weapons: DEFAULT_WEAPON_RULES });
  server = createGameServer({ maxRequests: 1000, maxSlowCalls: 1000, accounts, front });
  address = `http://127.0.0.1:${++port}`;
  await server.listen(port, '127.0.0.1');
}

/** Sends exactly this, where `fetch` would tidy up. */
const raw = (path: string, headers: Record<string, string> = {}, method = 'GET', body?: string) =>
  new Promise<{ status: number; headers: IncomingMessage['headers']; body: Buffer }>((done, fail) => {
    const asked = request({ host: '127.0.0.1', port, path, headers, method, agent: false }, (answer) => {
      const parts: Buffer[] = [];
      answer.on('data', (part: Buffer) => parts.push(part)).on('end', () => done({ status: answer.statusCode!, headers: answer.headers, body: Buffer.concat(parts) }));
    }).on('error', fail);
    if (body !== undefined) asked.write(body);
    asked.end();
  });
const signUp = (headers: Record<string, string> = {}) => {
  const body = JSON.stringify({ kind: 'regular', user: `u${Math.random().toString(36).slice(2, 12)}`, password: 'splash splash', pin: null, name: [0, 0], look: DEFAULT_LOOK });
  return raw('/multiplayer/api/sign-up', { origin: address, 'content-type': 'application/json', 'content-length': String(body.length), ...headers }, 'POST', body);
};

beforeEach(() => void (folder = mkdtempSync(join(tmpdir(), 'front-'))));
afterEach(async () => {
  await server.gracefullyShutdown(false);
  rmSync(folder, { recursive: true });
});

describe('the website', () => {
  beforeEach(() => open());

  it('is served with the same rules as by nginx', async () => {
    const nginx = readFileSync('deploy/nginx.conf', 'utf8');
    const rules = [...nginx.matchAll(/add_header (\S+) (?:"([^"]+)"|(\w[\w-]*)) always/g)].map(([, name, long, short]) => [name!.toLowerCase(), long ?? short]);
    expect(rules).toHaveLength(4);
    for (const path of ['/', '/assets/main-1.js', '/nothing', '/multiplayer/api/config']) {
      const { headers } = await raw(path);
      for (const [name, value] of rules) expect(headers[name!], `${path} ${name}`).toBe(value);
    }
    // Browsers have to notice a new version of the page and of the service worker.
    for (const path of ['/', '/sw.js', '/manifest.json']) expect((await raw(path)).headers['cache-control'], path).toBe('no-cache');
    expect((await raw('/assets/main-1.js')).headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect((await raw('/multiplayer/api/config')).headers['cache-control']).toBe('no-store');
    expect((await raw('/')).headers['x-powered-by']).toBeUndefined();
  });

  it('gives one address less of the slow calls than everybody has together', async () => {
    const nginx = readFileSync('deploy/nginx.conf', 'utf8');
    expect(nginx).toContain('limit_req_zone $slow_visitor zone=slow:2m rate=1r/s;');
    expect(nginx).toContain('limit_req zone=slow burst=11 nodelay;');
    // Without being signed in: refused at once, so that nothing is allowed again in between.
    const ticket = () => raw('/multiplayer/api/ticket', { origin: address, 'content-type': 'application/json', 'content-length': '2' }, 'POST', '{}');
    const states: number[] = [];
    for (let i = 0; i < 15; i++) states.push((await ticket()).status);
    expect(states.slice(0, 12)).not.toContain(429);
    expect(states.at(-1)).toBe(429);
    // Everything else still answers.
    expect((await raw('/multiplayer/api/config')).status).toBe(200);
  });

  it('comes compressed to those who can read it', async () => {
    for (const [path, type, text] of [['/', 'text/html', '<p>the game</p>'], ['/assets/main-1.js', 'text/javascript', 'play()']] as const) {
      const plain = await raw(path);
      const small = await raw(path, { 'accept-encoding': 'gzip, br' });
      expect([plain.headers['content-encoding'], plain.body.toString()]).toEqual([undefined, text]);
      expect([small.headers['content-encoding'], gunzipSync(small.body).toString()]).toEqual(['gzip', text]);
      for (const { headers } of [plain, small]) {
        expect(headers['content-type']).toContain(type);
        expect(headers.vary).toContain('Accept-Encoding');
      }
      expect(small.headers['cache-control']).toBe(plain.headers['cache-control']);
    }
  });

  it('gives nothing else away', async () => {
    for (const path of ['/nothing', '/assets/', '/assets/old.js', '/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/multiplayer', '/matchmake', '/api/config']) {
      const { status, body } = await raw(path, { 'accept-encoding': 'gzip' });
      expect(status, path).toBeGreaterThanOrEqual(400);
      expect(body.toString()).not.toContain('secret');
    }
    for (const panel of ['admin', 'admin-api', 'manage', 'monitor']) {
      for (const path of [`/multiplayer/${panel}/`, `/multiplayer//${panel}/`, `/${panel}/`]) expect((await raw(path)).status, path).toBe(404);
    }
  });
});

describe('the way to the game server', () => {
  const join = { version: PROTOCOL_VERSION, ticket: null, name: [0, 0] as [number, number], look: DEFAULT_LOOK };
  const nothing = () => {};
  const events = { onRoom: nothing, onMatch: nothing, onRoster: nothing, onSnapshot: nothing, onReward: nothing, onDropped: nothing, onRestored: nothing, onClosed: nothing };

  it('leads to rooms and accounts', async () => {
    await open();
    const client = await NetClient.create(`${address}/multiplayer`, join, events);
    await client.leave();
    const { status, headers } = await signUp();
    expect(status).toBe(200);
    expect(headers['set-cookie']![0]).toMatch(/HttpOnly; SameSite=Strict/);
  });

  it('is closed to other websites, also with invented headers', async () => {
    await open();
    const tries: Array<Record<string, string>> = [{}, { 'x-forwarded-host': 'evil.example' }];
    for (const more of tries) {
      const headers = { origin: 'http://evil.example', ...more };
      expect((await signUp(headers)).status).toBe(403);
      const status = await new Promise((done) => {
        const socket = new WebSocket(`ws://127.0.0.1:${port}/multiplayer/x/y?sessionId=z`, { headers });
        socket.on('unexpected-response', (_request, answer) => done(answer.statusCode)).on('open', () => done('open')).on('error', nothing);
      });
      expect(status).toBe(403);
    }
  });

  it('refuses large requests and floods', async () => {
    await open();
    const large = { 'content-type': 'application/json' };
    expect((await raw(`/multiplayer/matchmake/create/${APP_ID}`, { ...large, 'content-length': '20000' }, 'POST', 'x'.repeat(20_000)).catch(() => ({ status: 413 }))).status).toBe(413);
    expect((await raw(`/multiplayer/matchmake/create/${APP_ID}`, { ...large, 'transfer-encoding': 'chunked' }, 'POST', '{}')).status).toBe(411);
    const flood = async (headers: () => Record<string, string>) => {
      const states: number[] = [];
      for (let i = 0; i < 10; i++) states.push(...(await Promise.all(Array.from({ length: 20 }, () => raw('/multiplayer/api/config', headers())))).map(({ status }) => status));
      return states.filter((status) => status === 429).length;
    };
    // Inventing other addresses does not help.
    expect(await flood(() => ({ 'x-forwarded-for': `10.0.0.${Math.floor(Math.random() * 250)}` }))).toBeGreaterThan(50);
    expect((await raw('/')).status).toBe(200);
  });

  it('keeps at most 24 connections for each address', async () => {
    await open();
    const sockets = Array.from({ length: 30 }, () => new WebSocket(`ws://127.0.0.1:${port}/multiplayer/`));
    const opened = await Promise.all(sockets.map((socket) => new Promise<boolean>((done) => socket.on('open', () => done(true)).on('error', () => done(false)))));
    expect(opened.filter(Boolean)).toHaveLength(24);
    for (const socket of sockets) socket.terminate();
  });

  it('believes a web server in front that is known', async () => {
    await open({ gateways: ['127.0.0.1'] });
    const secure = { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'toys.example', origin: 'https://toys.example' };
    expect((await signUp(secure)).headers['set-cookie']![0]).toContain('; Secure');
    // Each visitor has limits of their own, by the last address, which is the one the web server has added.
    const states = await Promise.all(Array.from({ length: 100 }, (_, i) => raw('/multiplayer/api/config', { 'x-forwarded-for': `6.6.6.6, 10.0.0.${i}` })));
    expect(states.every(({ status }) => status === 200)).toBe(true);
  });

  it('still knows the web server in front while its name cannot be looked up', async () => {
    await open({ gateways: ['localhost', 'nowhere.invalid'], lookUpMs: 20 });
    const failing = vi.mocked(dns.lookup).mockRejectedValue(new Error('EAI_AGAIN'));
    try {
      const before = failing.mock.calls.length;
      await vi.waitFor(() => expect(failing.mock.calls.length).toBeGreaterThan(before + 4));
      expect((await signUp({ 'x-forwarded-proto': 'https' })).headers['set-cookie']![0]).toContain('Secure');
    } finally {
      failing.mockReset();
    }
  });

  it('does not believe others', async () => {
    await open();
    expect((await signUp({ 'x-forwarded-proto': 'https' })).headers['set-cookie']![0]).not.toContain('Secure');
  });
});
