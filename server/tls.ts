/**
 * HTTPS for installations without a web server in front, as the section "https" of the settings
 * asks for it. Whatever is wrong with it at the start stops the server: it must never be
 * unencrypted without anybody noticing.
 */
import { createPrivateKey, X509Certificate } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer as createHttpServer, type Server as HttpServer } from 'node:http';
import { createServer as createHttpsServer, type Server as HttpsServer } from 'node:https';
import { isAbsolute, join } from 'node:path';
import { createSecureContext } from 'node:tls';
import type { HttpsConfig } from './config';

/** How often it is looked for a renewed certificate. */
const LOOK_MS = 60_000;
/** How long before the end it is said that the certificate has not been renewed yet. */
const WARN_DAYS = 14;

/** What makes the server that listens, with or without encryption. */
export type MakeServer = () => HttpServer;

interface Pair {
  cert: Buffer;
  key: Buffer;
}
const same = (a: Pair, b: Pair): boolean => a.cert.equals(b.cert) && a.key.equals(b.key);
const reason = (error: unknown): string => (error as Error).message;

export class Tls {
  private readonly servers = new Set<HttpsServer>();
  private timer?: ReturnType<typeof setInterval>;
  /** What went wrong the last time, so that it is said only once. */
  private trouble = '';
  /** What has been said about the age of the certificate, so that this is said only once, too. */
  private age = '';

  private constructor(
    private readonly paths: { certificate: string; key: string },
    private pair: Pair,
  ) {}

  /** `folder` is where paths begin that are not absolute. */
  static async open({ certificate, key }: HttpsConfig, folder: string, everyMs = LOOK_MS): Promise<Tls> {
    const from = (path: string) => (isAbsolute(path) ? path : join(folder, path));
    // Checked when the settings are read.
    const paths = { certificate: from(certificate), key: from(key) };
    const tls = new Tls(paths, await load(paths));
    tls.checkAge();
    tls.timer = setInterval(() => void tls.look(), everyMs);
    tls.timer.unref();
    return tls;
  }

  close(): void {
    clearInterval(this.timer);
  }

  readonly make: MakeServer = () => {
    const server = createHttpsServer(this.pair);
    this.servers.add(server);
    server.on('close', () => this.servers.delete(server));
    // The same but for the sockets, as Node.js itself says.
    return server as unknown as HttpServer;
  };

  /** Takes a renewed certificate. Connections that are open keep the old one. */
  private async look(): Promise<void> {
    try {
      const pair = await load(this.paths);
      this.trouble = '';
      if (!same(pair, this.pair)) {
        this.pair = pair;
        for (const server of this.servers) server.setSecureContext(pair);
        console.log(`HTTPS uses the renewed certificate, valid until ${new X509Certificate(pair.cert).validTo}`);
      }
      this.checkAge();
    } catch (error) {
      // Perhaps only one of the two files has been replaced so far.
      if (this.trouble !== reason(error)) console.error(`The certificate from before stays in use. ${reason(error)}`);
      this.trouble = reason(error);
    }
  }

  /** A renewal that failed would otherwise only be noticed when browsers refuse the website. */
  private checkAge(): void {
    const { validTo, fingerprint256 } = new X509Certificate(this.pair.cert);
    const left = Date.parse(validTo) - Date.now();
    if (left >= WARN_DAYS * 24 * 60 * 60 * 1000) return;
    const age = `${fingerprint256} ${left < 0 ? 'over' : 'soon'}`;
    if (age === this.age) return;
    this.age = age;
    const what = `https: the certificate ${this.paths.certificate}`;
    if (left < 0) console.error(`${what} has expired on ${validTo}`);
    else console.warn(`${what} expires on ${validTo}. It has not been renewed yet`);
  }
}

async function load(paths: { certificate: string; key: string }): Promise<Pair> {
  const read = (what: string, path: string) =>
    readFile(path).catch((error: NodeJS.ErrnoException) => {
      const why = error.code === 'ENOENT' ? 'is not there' : error.code === 'EACCES' ? 'may not be read by the server' : `cannot be read (${error.code})`;
      throw new Error(`https: the ${what} ${path} ${why}`);
    });
  const [cert, key] = await Promise.all([read('certificate', paths.certificate), read('key', paths.key)]);
  const check = <T>(what: string, path: string, work: () => T): T => {
    try {
      return work();
    } catch (error) {
      throw new Error(`https: the ${what} ${path} cannot be used. It has to be a PEM file${what === 'key' ? ' without a password' : ''}: ${reason(error)}`, { cause: error });
    }
  };
  const certificate = check('certificate', paths.certificate, () => new X509Certificate(cert));
  const secret = check('key', paths.key, () => createPrivateKey(key));
  if (!certificate.checkPrivateKey(secret)) throw new Error(`https: the key ${paths.key} does not belong to the certificate ${paths.certificate}`);
  check('certificate', paths.certificate, () => createSecureContext({ cert, key }));
  return { cert, key };
}

/** Leads http:// to https://. */
export async function redirect(from: number, to: number, host?: string): Promise<HttpServer> {
  const server = createHttpServer((request, response) => {
    let name: string;
    try {
      name = new URL(`http://${request.headers.host}`).hostname;
    } catch {
      return void response.writeHead(400).end();
    }
    const path = request.url?.startsWith('/') ? request.url : '/';
    // Not kept by browsers, for the day on which somebody switches HTTPS off.
    response.writeHead(308, { Location: `https://${name}${to === 443 ? '' : `:${to}`}${path}`, 'Cache-Control': 'no-store' }).end();
  });
  await new Promise<void>((done, fail) => server.once('error', fail).listen(from, host, done));
  return server;
}
