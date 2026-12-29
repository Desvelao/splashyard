import { execFile } from 'node:child_process';
import { copyFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer as createHttpServer, type Server as HttpServer } from 'node:http';
import { get } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect, type TLSSocket } from 'node:tls';
import { promisify } from 'node:util';
import type { Server } from '@colyseus/core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGameServer } from '../../server/createServer';
import { createFront } from '../../server/front';
import { redirect, Tls } from '../../server/tls';
import { APP_ID } from '../../src/app';
import { PROTOCOL_VERSION } from '../../src/net/protocol';
import { makeWebsite } from './website';

const PORT = 25711;
const run = promisify(execFile);
let made: string;
let folder: string;
const open: Tls[] = [];

/** As docs/https.md says. */
const create = (name: string) =>
  run('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '825', '-keyout', join(made, `${name}.key`), '-out', join(made, `${name}.pem`), '-subj', `/CN=${name}`, '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1']);
const place = async (cert: string, key = cert) => {
  await copyFile(join(made, `${key}.key`), join(folder, 'key.pem'));
  await copyFile(join(made, `${cert}.pem`), join(folder, 'cert.pem'));
};
const start = async (everyMs?: number) => {
  const tls = await Tls.open({ redirectPort: null, certificate: 'cert.pem', key: join(folder, 'key.pem') }, folder, everyMs);
  open.push(tls);
  return tls;
};
/** The name in the certificate that a new connection gets. */
const shown = () =>
  new Promise<string>((done, fail) => {
    const socket: TLSSocket = connect({ port: PORT, host: '127.0.0.1', rejectUnauthorized: false }, () => {
      done(String(socket.getPeerCertificate().subject.CN));
      socket.destroy();
    }).on('error', fail);
  });
const ask = (path: string) =>
  new Promise<{ status?: number; body: string }>((done, fail) => {
    get({ port: PORT, host: '127.0.0.1', path, rejectUnauthorized: false, agent: false }, (response) => {
      let body = '';
      response.on('data', (part) => (body += part)).on('end', () => done({ status: response.statusCode, body }));
    }).on('error', fail);
  });

beforeAll(async () => {
  made = await mkdtemp(join(tmpdir(), 'made-'));
  await Promise.all(['first', 'second'].map(create));
});
afterAll(() => rm(made, { recursive: true }));
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'tls-'));
  await place('first');
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(async () => {
  for (const tls of open.splice(0)) tls.close();
  await rm(folder, { recursive: true });
  vi.restoreAllMocks();
});

describe('what stops the start', () => {
  it.each([
    ['a missing certificate', () => rm(join(folder, 'cert.pem')), /certificate .*cert\.pem is not there/],
    ['a key of another certificate', () => place('first', 'second'), /does not belong/],
    ['something else than a certificate', () => writeFile(join(folder, 'cert.pem'), 'hello'), /certificate .* cannot be used/],
    ['something else than a key', () => writeFile(join(folder, 'key.pem'), 'hello'), /key .* cannot be used/],
  ])('%s', async (_, spoil, message) => {
    await spoil();
    await expect(start()).rejects.toThrow(message);
  });
});

describe('the age of the certificate', () => {
  const DAY = 24 * 60 * 60 * 1000;
  /** The test certificates are valid for 825 days. */
  const after = (days: number) => {
    const at = Date.now() + days * DAY;
    vi.spyOn(Date, 'now').mockReturnValue(at);
  };
  const looks = () => new Promise((done) => setTimeout(done, 200));

  it('is said once before the end and once after it, however often it is looked', async () => {
    await start(10);
    await looks();
    expect(console.warn).not.toHaveBeenCalled();
    after(820);
    await looks();
    expect(vi.mocked(console.warn).mock.calls).toEqual([[expect.stringMatching(/expires on/)]]);
    expect(console.error).not.toHaveBeenCalled();
    vi.mocked(Date.now).mockRestore();
    after(830);
    await looks();
    expect(vi.mocked(console.error).mock.calls).toEqual([[expect.stringMatching(/has expired on/)]]);
    expect(console.warn).toHaveBeenCalledTimes(1);
  });
});

describe('the game over https', () => {
  let server: Server;
  const serve = async (tls: Tls) => {
    server = createGameServer({ front: await createFront({ webDir: makeWebsite(folder), make: tls.make, encrypted: true }) });
    await server.listen(PORT);
  };
  afterEach(() => server.gracefullyShutdown(false));

  it('answers, and lets a room be joined', async () => {
    await serve(await start());
    expect((await ask('/')).body).toContain('the game');
    await expect(fetch(`http://127.0.0.1:${PORT}/`)).rejects.toThrow();
    // Another process, because trusting a certificate counts for a whole one.
    const script = `
      const base = 'https://127.0.0.1:${PORT}';
      const seat = await (await fetch(base + '/multiplayer/matchmake/create/${APP_ID}', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ version: ${PROTOCOL_VERSION}, ticket: null, name: [0, 0], look: {} }) })).json();
      const { roomId, processId } = seat.room ?? seat;
      const socket = new WebSocket(base.replace('http', 'ws') + '/multiplayer/' + processId + '/' + roomId + '?sessionId=' + seat.sessionId);
      socket.onmessage = () => { console.log('joined'); process.exit(); };
      socket.onerror = () => process.exit(1);`;
    const { stdout } = await run(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, NODE_EXTRA_CA_CERTS: join(made, 'first.pem') } });
    expect(stdout.trim()).toBe('joined');
  });

  it('takes a renewed certificate without a restart, but no broken one', async () => {
    await serve(await start(20));
    expect(await shown()).toBe('first');
    await writeFile(join(folder, 'cert.pem'), 'half');
    await vi.waitFor(() => expect(console.error).toHaveBeenCalledWith(expect.stringContaining('stays in use')));
    expect(await shown()).toBe('first');
    await place('second');
    await vi.waitFor(async () => expect(await shown()).toBe('second'), 5000);
  });
});

describe('the redirect', () => {
  let server: HttpServer | undefined;
  afterEach(() => new Promise((done) => (server ? server.close(done) : done(undefined))));
  const to = async (port: number, path: string) => {
    server = await redirect(PORT, port);
    const { status, headers } = await fetch(`http://localhost:${PORT}${path}`, { redirect: 'manual' });
    return [status, headers.get('location')];
  };

  it('keeps the name and the path', async () => expect(await to(443, '/?room=ABCDE')).toEqual([308, 'https://localhost/?room=ABCDE']));
  it('names another port', async () => expect(await to(8443, '//evil.example')).toEqual([308, 'https://localhost:8443//evil.example']));
  it('says so if the port is taken', async () => {
    server = createHttpServer();
    await new Promise<void>((done) => server!.listen(PORT, done));
    await expect(redirect(PORT, 443)).rejects.toThrow('EADDRINUSE');
  });
});
