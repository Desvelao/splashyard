import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { matchMaker } from '@colyseus/core';
import { APP_ID, APP_VERSION } from '../src/app';
import { ACCOUNT_KINDS } from '../src/net/accounts';
import type { Counts, Store } from './accounts/Store';

/** Chosen by whoever runs the server. Never sent to players: the token is a secret. */
export interface MetricsSettings {
  enabled: boolean;
  /** Null: anyone who reaches the game can read the numbers. */
  token: string | null;
}

export const NO_METRICS: MetricsSettings = { enabled: false, token: null };

/** What can be sent in a header, and is not guessed quickly. */
export const METRICS_TOKEN = /^[\x21-\x7e]{16,200}$/;

/** However often somebody asks, the database is counted this seldom. In milliseconds. */
const COUNT_AGAIN = 10_000;

const PREFIX = APP_ID.replace(/-/g, '_');

const digest = (text: string): Buffer => createHash('sha256').update(text).digest();

/** Totals for Prometheus. No names and no addresses. */
export class Metrics {
  private counted: { at: number; counts: Promise<Counts | null> } | null = null;

  constructor(
    public settings: MetricsSettings,
    private readonly store: Store,
    private readonly now: () => number = Date.now,
  ) {}

  readonly handler = (request: IncomingMessage, response: ServerResponse): void => {
    const { enabled, token } = this.settings;
    const answer = (status: number, text: string, headers: Record<string, string> = {}): void => {
      response.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...headers });
      response.end(text);
    };
    if (!enabled) return answer(404, 'Not found\n');
    if (request.method !== 'GET' && request.method !== 'HEAD') return answer(405, 'Only GET\n', { allow: 'GET' });
    if (token && !timingSafeEqual(digest(request.headers.authorization ?? ''), digest(`Bearer ${token}`))) {
      return answer(401, 'Unauthorized\n', { 'www-authenticate': 'Bearer' });
    }
    void this.text().then(
      (text) => answer(200, text, { 'content-type': 'text/plain; version=0.0.4; charset=utf-8' }),
      () => answer(500, 'The numbers cannot be read\n'),
    );
  };

  async text(): Promise<string> {
    const lines: string[] = [];
    const gauge = (name: string, help: string, ...samples: Array<[labels: string, value: number]>): void => {
      lines.push(`# HELP ${name} ${help}`, `# TYPE ${name} gauge`);
      for (const [labels, value] of samples) lines.push(`${name}${labels} ${value}`);
    };
    const counts = await this.counts();
    const { roomCount, ccu } = matchMaker.stats.local;
    gauge(`${PREFIX}_build_info`, 'The version of the server. Always 1.', [`{version="${APP_VERSION}"}`, 1]);
    gauge(`${PREFIX}_database_up`, 'Whether the accounts can be reached.', ['', counts ? 1 : 0]);
    gauge(`${PREFIX}_rooms`, 'Open rooms.', ['', roomCount]);
    gauge(`${PREFIX}_players`, 'Players connected to rooms.', ['', ccu]);
    if (counts) {
      gauge(`${PREFIX}_accounts`, 'Accounts by type.', ...ACCOUNT_KINDS.map((kind): [string, number] => [`{kind="${kind}"}`, counts.accounts[kind]]));
      gauge(`${PREFIX}_profiles`, 'Players of all accounts.', ['', counts.profiles]);
    }
    gauge('process_start_time_seconds', 'Start time of the process since the Unix epoch.', ['', Math.round(this.now() / 1000 - process.uptime())]);
    gauge('process_resident_memory_bytes', 'Resident memory size.', ['', process.memoryUsage.rss()]);
    return `${lines.join('\n')}\n`;
  }

  /** Null if the database does not answer. */
  private counts(): Promise<Counts | null> {
    if (!this.counted || this.now() - this.counted.at >= COUNT_AGAIN) {
      this.counted = { at: this.now(), counts: this.store.counts().catch(() => null) };
    }
    return this.counted.counts;
  }
}
