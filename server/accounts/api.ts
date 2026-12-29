import type { IncomingMessage, ServerResponse } from 'node:http';
import { APP_ID } from '../../src/app';
import { readLook } from '../../src/characters/CharacterLook';
import {
  ACCOUNT_KINDS,
  ACCOUNT_RULES,
  DAILY_CHOICES,
  READING,
  TOGETHER_CHOICES,
  type ApiCalls,
  type ApiPath,
} from '../../src/net/accounts';
import { isPlayerName, type PlayerName } from '../../src/net/names';
import { isSameSite } from '../origin';
import { AccountError, SESSION_DAYS, type Accounts } from './Accounts';
import type { AccountRow } from './Store';

const MAX_BODY_BYTES = 4096;
const COOKIE = `${APP_ID}-session`;
/** Checking a password is slow work, so everybody together can only ask for this many. */
const SLOW: readonly ApiPath[] = [
  '/sign-up', '/sign-in', '/recover', '/password', '/pin', '/check-pin', '/delete-account',
  '/profile/add', '/profile/limits', '/profile/reset', '/profile/delete', '/ticket',
];
const MAX_SLOW_CALLS = 30;
const SLOW_WINDOW_MS = 10_000;

type Data = Record<string, unknown>;

/** What a call gives back. `token` starts a session, null ends it. */
interface Answer<P extends ApiPath> {
  body: ApiCalls[P][1];
  token?: string | null;
}

interface Call {
  data: Data;
  token: string | null;
  /** Refuses if nobody is signed in. */
  account(): Promise<AccountRow>;
}

type Routes = { [P in ApiPath]: (call: Call) => Promise<Answer<P>> };

// Every reader returns a checked value, or refuses.

const nonsense = (message = 'This does not work. Please reload the page.'): AccountError => new AccountError(400, message);

function text(value: unknown, max = 100): string {
  if (typeof value !== 'string' || value.length > max) throw nonsense();
  return value;
}

export function readUser(value: unknown): string {
  const user = text(value).trim().toLowerCase();
  if (!ACCOUNT_RULES.user.test(user)) throw nonsense('User names have 3 to 20 letters or digits.');
  return user;
}

function readNewPassword(value: unknown): string {
  const { min, max } = ACCOUNT_RULES.password;
  const password = text(value, max);
  if (password.length < min) throw nonsense(`The password needs at least ${min} characters.`);
  return password;
}

function readNewPin(value: unknown): string {
  const pin = text(value);
  if (!ACCOUNT_RULES.pin.test(pin)) throw nonsense('The PIN needs 4 to 6 digits.');
  return pin;
}

const optional = <T>(value: unknown, read: (value: unknown) => T): T | null => (value === null ? null : read(value));

function readName(value: unknown): PlayerName {
  if (!isPlayerName(value)) throw nonsense();
  return typeof value === 'string' ? value : [value[0], value[1]];
}

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export function readId(value: unknown): string {
  if (typeof value !== 'string' || !ID.test(value)) throw nonsense();
  return value;
}

function oneOf<T>(options: readonly T[], value: unknown): T {
  const found = options.find((option) => option === value);
  if (found === undefined) throw nonsense();
  return found;
}

function count(value: unknown): number {
  if (!Number.isInteger(value) || (value as number) < 0) throw nonsense();
  return value as number;
}

function flag(value: unknown): boolean {
  if (typeof value !== 'boolean') throw nonsense();
  return value;
}

function createRoutes(accounts: Accounts): Routes {
  return {
    '/config': async () => ({ body: accounts.config }),
    '/health': async () => {
      await accounts.store.ping();
      return { body: { ok: true } };
    },
    '/me': async ({ token }) => {
      const account = await accounts.find(token);
      return { body: { account: account && (await accounts.describe(account)) } };
    },
    '/sign-up': async ({ data }) => {
      const { token, ...body } = await accounts.signUp(
        oneOf(ACCOUNT_KINDS, data.kind),
        readUser(data.user),
        readNewPassword(data.password),
        optional(data.pin, readNewPin),
        readName(data.name),
        readLook(data.look),
      );
      return { body, token };
    },
    '/sign-in': async ({ data }) => {
      const { token, ...body } = await accounts.signIn(text(data.user).trim().toLowerCase(), text(data.password));
      return { body, token };
    },
    '/sign-out': async ({ token }) => {
      if (token) await accounts.signOut(token);
      return { body: { account: null }, token: null };
    },
    '/recover': async ({ data }) => {
      const { token, ...body } = await accounts.recover(
        text(data.user).trim().toLowerCase(),
        text(data.recoveryCode),
        readNewPassword(data.password),
        optional(data.pin, readNewPin),
      );
      return { body, token };
    },
    '/password': async ({ data, account }) => {
      const { token, ...body } = await accounts.changePassword(
        await account(),
        text(data.current),
        readNewPassword(data.password),
        optional(data.pin, text),
      );
      return { body, token };
    },
    '/pin': async ({ data, account }) => ({
      body: { account: await accounts.setPin(await account(), readNewPin(data.pin), text(data.secret)) },
    }),
    '/check-pin': async ({ data, account }) => {
      const who = await account();
      await accounts.checkPin(who, text(data.pin));
      return { body: { account: await accounts.describe(who) } };
    },
    '/delete-account': async ({ data, account }) => {
      await accounts.deleteAccount(await account(), text(data.secret));
      return { body: { account: null }, token: null };
    },
    '/profile/add': async ({ data, account }) => ({
      body: {
        account: await accounts.addProfile(await account(), readName(data.name), readLook(data.look), text(data.secret)),
      },
    }),
    '/profile/change': async ({ data, account }) => ({
      body: {
        account: await accounts.changeProfile(await account(), readId(data.profile), readName(data.name), readLook(data.look)),
      },
    }),
    '/profile/limits': async ({ data, account }) => ({
      body: {
        account: await accounts.setLimits(
          await account(),
          readId(data.profile),
          oneOf(TOGETHER_CHOICES, data.together),
          oneOf(DAILY_CHOICES, data.dailyMinutes),
          text(data.pin),
        ),
      },
    }),
    '/profile/reset': async ({ data, account }) => ({
      body: { account: await accounts.resetProfile(await account(), readId(data.profile), text(data.secret)) },
    }),
    '/profile/delete': async ({ data, account }) => ({
      body: { account: await accounts.deleteProfile(await account(), readId(data.profile), text(data.secret)) },
    }),
    '/solo/start': async ({ data, account }) => ({
      body: await accounts.startSolo(await account(), readId(data.profile)),
    }),
    '/solo/beat': async ({ data, account }) => ({
      body: await accounts.beatSolo(await account(), readId(data.match), flag(data.playing)),
    }),
    '/solo/finish': async ({ data, account }) => {
      const stats = (typeof data.stats === 'object' && data.stats !== null ? data.stats : {}) as Data;
      return {
        body: await accounts.finishSolo(await account(), readId(data.match), {
          soaks: count(stats.soaks),
          targets: count(stats.targets),
          tiles: count(stats.tiles),
          won: flag(stats.won),
        }),
      };
    },
    '/ticket': async ({ data, account }) => ({
      body: { ticket: await accounts.createTicket(await account(), readId(data.profile), optional(data.pin, text)) },
    }),
  };
}

function readCookie(request: IncomingMessage): string | null {
  for (const part of (request.headers.cookie ?? '').split(';')) {
    const [name, value] = part.trim().split('=');
    if (name === COOKIE && value) return value;
  }
  return null;
}

/** Only sent back by the same website, and hidden from its scripts. */
function writeCookie(request: IncomingMessage, token: string | null): string {
  const secure = request.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  const age = token ? SESSION_DAYS * 24 * 60 * 60 : 0;
  return `${COOKIE}=${token ?? ''}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure}`;
}

async function readBody(request: IncomingMessage): Promise<Data> {
  if (!/^application\/json\b/.test(request.headers['content-type'] ?? '')) throw nonsense();
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request as AsyncIterable<Buffer>) {
    size += part.length;
    if (size > MAX_BODY_BYTES) throw nonsense();
    parts.push(part);
  }
  let data: unknown;
  try {
    data = JSON.parse(Buffer.concat(parts).toString('utf8'));
  } catch {
    throw nonsense();
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) throw nonsense();
  return data as Data;
}

export interface ApiOptions {
  maxSlowCalls?: number;
}

export type ApiHandler = (request: IncomingMessage, response: ServerResponse) => void;

/** Answers requests about accounts. */
export function createApi(accounts: Accounts, { maxSlowCalls = MAX_SLOW_CALLS }: ApiOptions = {}): ApiHandler {
  const routes = createRoutes(accounts);
  let calls = 0;
  let windowStart = 0;
  const limitSlowCalls = (path: ApiPath): void => {
    if (!SLOW.includes(path)) return;
    const now = Date.now();
    if (now - windowStart > SLOW_WINDOW_MS) {
      windowStart = now;
      calls = 0;
    }
    if (++calls > maxSlowCalls) throw new AccountError(429, 'Too many tries. Please wait a moment.');
  };

  const answer = async (request: IncomingMessage): Promise<Answer<ApiPath>> => {
    const path = (request.url ?? '').split('?')[0] as ApiPath;
    if (!Object.hasOwn(routes, path)) throw new AccountError(404, 'There is nothing here.');
    const reads = READING.includes(path);
    if (request.method !== (reads ? 'GET' : 'POST')) throw nonsense();
    // Browsers always tell where a changing request comes from.
    const headers = new Headers(
      ['origin', 'host', 'x-forwarded-host'].flatMap((name): Array<[string, string]> => {
        const value = request.headers[name];
        return typeof value === 'string' ? [[name, value]] : [];
      }),
    );
    if (!isSameSite(headers) || (!reads && !headers.has('origin'))) {
      throw new AccountError(403, 'Not from this website');
    }
    const data = reads ? {} : await readBody(request);
    limitSlowCalls(path);
    const token = readCookie(request);
    return routes[path]({
      data,
      token,
      account: async () => {
        const account = await accounts.find(token);
        if (!account) throw new AccountError(401, 'Please sign in again.');
        return account;
      },
    });
  };

  return (request, response) => {
    const send = (status: number, body: unknown, headers: Record<string, string> = {}): void => {
      response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers });
      response.end(JSON.stringify(body));
    };
    answer(request).then(
      ({ body, token }) => send(200, body, token === undefined ? {} : { 'set-cookie': writeCookie(request, token) }),
      (error: unknown) => {
        // The rest of a huge request is not worth reading.
        if (!request.readableEnded) response.setHeader('connection', 'close');
        if (error instanceof AccountError) return send(error.status, { error: error.message });
        // Never tells the browser details. The log gets the kind of problem, but nothing about people.
        console.error(`Accounts are not available: ${describe(error)}`);
        send(503, { error: 'Accounts do not work at the moment. Please try again later.' });
      },
    );
  };
}

function describe(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error && error.code) return String(error.code);
  return error instanceof Error ? error.name : 'unknown problem';
}
