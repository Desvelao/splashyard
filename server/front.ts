/**
 * The website and the way to the game server, for installations without a web server in front.
 * The same rules as in deploy/nginx.conf. Nothing about visitors is written down.
 */
import { lookup } from 'node:dns/promises';
import { existsSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { join, resolve } from 'node:path';
import type { Duplex } from 'node:stream';
import express from 'express';
import { SERVER_PATH } from '../src/net/protocol';

/** What each address may ask of the game server. */
const PER_SECOND = 20;
const BURST = 60;
/**
 * What one address may ask of the calls that check a password or open or enter a room. Less than
 * what everybody together may, see createServer.ts and accounts/api.ts, so that nobody can use that
 * up alone. The same calls as in deploy/nginx.conf.
 */
const SLOW_PATH = /^\/multiplayer\/+(matchmake\/|api\/(sign-up|sign-in|recover|password|pin|check-pin|delete-account|profile\/(add|limits|reset|delete)|ticket)(\?|$))/;
const SLOW_PER_SECOND = 1;
const SLOW_BURST = 12;
/** Up to three families behind one address. */
const CONNECTIONS = 24;
const MAX_BODY_BYTES = 16 * 1024;
/** Containers get new addresses when they are made again. */
const LOOK_UP_MS = 10_000;

const HEADERS = {
  // Scripts only from this website. The physics engine is WebAssembly.
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

const TYPES: Record<string, string> = {
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  html: 'text/html; charset=utf-8',
  svg: 'image/svg+xml',
  json: 'application/json',
};

export interface FrontOptions {
  /** The built website. */
  webDir: string;
  /** Host names or addresses of web servers in front, which may say for whom they ask. */
  gateways?: readonly string[];
  /** How often their addresses are looked up. */
  lookUpMs?: number;
  /** Makes the server that listens, for encrypted connections. */
  make?: () => Server;
  encrypted?: boolean;
}

const plain = (address = ''): string => address.replace(/^::ffff:/, '');

/** Counts what an address does. Kept in memory only. */
class Visitors {
  private readonly known = new Map<string, { tokens: number; at: number; open: number }>();

  constructor(
    private readonly perSecond: number,
    private readonly burst: number,
  ) {}

  /** Null if it may not. Otherwise a function that ends the connection. */
  enter(address: string, now = Date.now()): (() => void) | null {
    const one = this.known.get(address) ?? { tokens: this.burst, at: now, open: 0 };
    this.known.set(address, one);
    one.tokens = Math.min(this.burst, one.tokens + ((now - one.at) / 1000) * this.perSecond);
    one.at = now;
    if (one.tokens < 1 || one.open >= CONNECTIONS) return null;
    one.tokens--;
    one.open++;
    let left = false;
    return () => {
      if (!left) one.open--;
      left = true;
    };
  }

  /** Forgets everybody whose limits are fresh again. */
  tidy(now = Date.now()): void {
    for (const [address, { at, open }] of this.known) {
      if (open === 0 && now - at > (this.burst / this.perSecond) * 1000) this.known.delete(address);
    }
  }
}

function createWebsite(webDir: string): express.Express {
  const root = resolve(webDir);
  if (!existsSync(join(root, 'index.html'))) throw new Error(`The website is not in ${root}`);
  const site = express();
  site.disable('x-powered-by');
  // The compressed files were made during the build.
  site.use((request, response, next) => {
    const path = request.path === '/' ? '/index.html' : request.path;
    const type = TYPES[/\.(\w+)$/.exec(path)?.[1] ?? ''];
    if (!type || !['GET', 'HEAD'].includes(request.method)) return next();
    response.vary('Accept-Encoding');
    if (!request.acceptsEncodings('gzip')) return next();
    response.sendFile(`${path.slice(1)}.gz`, { root, cacheControl: false, headers: { ...cache(path), 'Content-Type': type, 'Content-Encoding': 'gzip' } }, (error) => {
      if (error && !response.headersSent) next();
    });
  });
  site.use(express.static(root, { redirect: false, cacheControl: false, setHeaders: (response, path) => void response.set(cache(path.slice(root.length))) }));
  site.use((_request, response) => void response.status(404).set('Cache-Control', 'no-cache').type('text').send('There is nothing here.'));
  return site;
}

/** The names in assets/ change with their content. Everything else is always checked for a newer version. */
const cache = (path: string): Record<string, string> => ({
  'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
});

/**
 * An HTTP server that answers for the website itself, and gives everything below
 * `SERVER_PATH` to whoever listens to it, as if that were asked directly.
 */
export async function createFront({ webDir, gateways = [], lookUpMs = LOOK_UP_MS, make = createServer, encrypted = false }: FrontOptions): Promise<Server> {
  const site = createWebsite(webDir);
  const visitors = new Visitors(PER_SECOND, BURST);
  const slow = new Visitors(SLOW_PER_SECOND, SLOW_BURST);
  let trusted = new Set<string>();
  /** By name, as last found: a lookup that fails for a moment does not make a gateway a stranger. */
  const addresses = new Map<string, string[]>();
  const find = async (): Promise<void> => {
    await Promise.all(
      gateways.map((name) =>
        lookup(name, { all: true }).then(
          (found) => void addresses.set(name, found.map(({ address }) => plain(address))),
          () => {},
        ),
      ),
    );
    trusted = new Set([...addresses.values()].flat());
  };
  await find();
  const timer = setInterval(() => {
    visitors.tidy();
    slow.tidy();
    void find();
  }, lookUpMs);
  timer.unref();

  /** Whoever comes directly could write anything into these headers. */
  const identify = ({ headers, socket }: IncomingMessage): string => {
    const peer = plain(socket.remoteAddress);
    const isGateway = trusted.has(peer);
    // Only the last entry is the gateway's own.
    const named = String(headers['x-forwarded-for'] ?? '').split(',').at(-1)!.trim();
    const address = isGateway && named ? plain(named) : peer;
    for (const name of ['x-real-ip', 'x-client-ip', 'forwarded']) delete headers[name];
    headers['x-forwarded-for'] = address;
    if (!isGateway) {
      delete headers['x-forwarded-host'];
      delete headers['x-forwarded-proto'];
    }
    if (encrypted) headers['x-forwarded-proto'] = 'https';
    return address;
  };
  /** Before the path is shortened. False if this address has asked too much of the slow calls. */
  const maySlow = (url: string, address: string): boolean => {
    if (!SLOW_PATH.test(url)) return true;
    const leave = slow.enter(address);
    // Only how often counts here, not how many at once.
    leave?.();
    return leave !== null;
  };
  /** Takes the path of the game server away. False if the request is for the website. */
  const isForGame = (request: IncomingMessage): boolean => {
    if (!request.url?.startsWith(`${SERVER_PATH}/`)) return false;
    request.url = request.url.slice(SERVER_PATH.length);
    return true;
  };
  const refuse = (response: ServerResponse, status: number): void =>
    void response.writeHead(status, { 'Cache-Control': 'no-store', Connection: 'close' }).end();

  const server = make();
  server.on('close', () => clearInterval(timer));
  const emit = server.emit.bind(server);

  const onRequest = (request: IncomingMessage, response: ServerResponse): boolean => {
    for (const [name, value] of Object.entries(HEADERS)) response.setHeader(name, value);
    const address = identify(request);
    const url = request.url ?? '';
    if (!isForGame(request)) {
      site(request, response);
      return true;
    }
    const leave = visitors.enter(address);
    if (!leave) return refuse(response, 429), true;
    response.on('close', leave);
    if (!maySlow(url, address)) return refuse(response, 429), true;
    // Browsers always tell the length.
    if (request.headers['transfer-encoding']) return refuse(response, 411), true;
    if (Number(request.headers['content-length'] ?? 0) > MAX_BODY_BYTES) return refuse(response, 413), true;
    response.setHeader('Cache-Control', 'no-store');
    return emit('request', request, response);
  };
  const onUpgrade = (request: IncomingMessage, socket: Duplex, head: Buffer): boolean => {
    const address = identify(request);
    const isGame = isForGame(request);
    const leave = isGame ? visitors.enter(address) : null;
    if (!leave) {
      socket.on('error', () => socket.destroy());
      socket.end(`HTTP/1.1 ${isGame ? '429 Too Many Requests' : '404 Not Found'}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
      return true;
    }
    socket.on('close', leave);
    return emit('upgrade', request, socket, head);
  };
  server.emit = (event: string, ...given: unknown[]): boolean => {
    if (event === 'request') return onRequest(given[0] as IncomingMessage, given[1] as ServerResponse);
    if (event === 'upgrade') return onUpgrade(given[0] as IncomingMessage, given[1] as Duplex, given[2] as Buffer);
    return emit(event, ...given);
  };
  return server;
}
