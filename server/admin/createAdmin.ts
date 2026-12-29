import type { Metrics, MetricsSettings } from '../metrics';
import { randomBytes } from 'node:crypto';
import { readdir, stat } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { join } from 'node:path';
import { admin, defineAdminResource } from '@colyseus/admin';
import { Hash, JWT } from '@colyseus/auth';
import { matchMaker } from '@colyseus/core';
import { monitor } from '@colyseus/monitor';
import express, { type RequestHandler } from 'express';
import type { Accounts } from '../accounts/Accounts';
import type { AdminConfig } from '../config';
import { APP_NAME, APP_VERSION } from '../../src/app';
import type { PublicConfig } from '../../src/net/accounts';
import { IssuedCodes } from './IssuedCodes';
import { createManagePage } from './manage';
import { openPanelDatabase, type PanelDatabase, type PanelStore } from './panelDatabase';

const SESSION_SECONDS = 12 * 60 * 60;
/** Milliseconds until the next try, if the database does not answer yet. */
const RETRY = 5000;
const BACKUPS = process.env.BACKUP_FOLDER ?? '/backups';

interface AdminServices {
  store: PanelStore;
  accounts: Accounts;
  /** Writes the settings into the file. Throws if that is impossible. */
  saveConfig(config: PublicConfig): void;
  /** Both or neither: without them the panel says nothing about monitoring. */
  metrics?: Metrics;
  saveMetrics?(settings: MetricsSettings): void;
  port: number;
  /** Without it all addresses of this computer. */
  host?: string;
  /** For encrypted connections. Without it they are not. */
  makeServer?: () => Server;
}

/** The person from the settings is the only administrator, with exactly this password. */
async function appointAdmin({ database, keepOnlyAdmin }: PanelDatabase, { email, password }: AdminConfig): Promise<void> {
  const { onFindUserByEmail, onRegisterWithEmailAndPassword } = database.auth.settings;
  const find = async () => (await onFindUserByEmail!(email)) as { id: string; password: string } | null | undefined;
  let user = await find();
  if (!user) {
    await onRegisterWithEmailAndPassword!(email, await Hash.make(password), {});
    user = await find();
  } else if (!(await Hash.verify(password, user.password))) {
    await database.auth.setPasswordHash(user.id, await Hash.make(password));
    // Whoever knew the old password is signed out.
    await database.auth.bumpTokenVersion(user.id);
  }
  if (!user) throw new Error('The administrator could not be created');
  await database.moderation.setRole(user.id, 'admin');
  await keepOnlyAdmin(user.id);
}

/** Daily backups are made every day, so an older one means that something is wrong. */
const OLD_BACKUP_MS = 2 * 24 * 60 * 60 * 1000;

async function lastBackup(): Promise<string> {
  try {
    const files = (await readdir(BACKUPS)).filter((name) => /\.(dump|sqlite)$/.test(name));
    const times = await Promise.all(files.map(async (name) => (await stat(join(BACKUPS, name))).mtimeMs));
    if (times.length === 0) return 'None yet';
    const newest = Math.max(...times);
    const warning = Date.now() - newest > OLD_BACKUP_MS ? ' – too old, see the log of the server' : '';
    return `${new Date(newest).toLocaleString('en-GB')}${warning}`;
  } catch {
    return 'Not set up';
  }
}

export async function createAdminApp(config: AdminConfig, { store, accounts, saveConfig, metrics, saveMetrics }: Pick<AdminServices, 'store' | 'accounts' | 'saveConfig' | 'metrics' | 'saveMetrics'>) {
  // New with every start, so a restart also signs the administrator out.
  JWT.settings.secret = randomBytes(32).toString('base64url');
  const panelDatabase = await openPanelDatabase(store);
  const { database, accountsTable, profilesTable } = panelDatabase;
  // Before anybody can reach the panel: without an administrator, the first visitor could become one.
  await appointAdmin(panelDatabase, config);

  const issued = new IssuedCodes();
  const readOnly = { create: 'deny', update: 'deny' } as const;
  const panel = admin({
    database: database as never,
    tables: { accounts: accountsTable, profiles: profilesTable, adminAudit: database.tables.adminAudit },
    resources: {
      accounts: defineAdminResource(accountsTable, {
        label: 'Accounts',
        icon: 'team',
        list: { columns: ['user_name', 'kind', 'password_tries', 'pin_tries'], defaultSort: { field: 'user_name', order: 'asc' } },
        columns: { user_name: { label: 'User name' }, kind: { label: 'Type' }, password_tries: { label: 'Wrong passwords' }, pin_tries: { label: 'Wrong PINs' } },
        policies: { ...readOnly, list: ['admin'], read: ['admin'], delete: ['admin'] },
        actions: [
          {
            name: 'new_recovery_code',
            label: 'New recovery code',
            perRow: true,
            roles: ['admin'],
            confirm: { title: 'Issue a new recovery code?', description: 'The old one stops working. The new one is on the dashboard for ten minutes.' },
            handler: async ({ id, user_name: user }: { id: string; user_name: string }) =>
              issued.add(user, await accounts.issueRecoveryCode(id)),
          },
          {
            name: 'sign_out',
            label: 'Sign out everywhere',
            perRow: true,
            roles: ['admin'],
            handler: async ({ id }: { id: string }) => accounts.signOutEverywhere(id),
          },
        ],
      }),
      profiles: defineAdminResource(profilesTable, {
        label: 'Players',
        icon: 'user',
        list: { columns: ['account_id', 'name', 'progress', 'together', 'daily_minutes'] },
        columns: { account_id: { label: 'Account', linkTo: { resource: 'accounts' } } },
        policies: { ...readOnly, list: ['admin'], read: ['admin'], delete: 'deny' },
        actions: [
          {
            name: 'delete_player',
            label: 'Delete player',
            perRow: true,
            roles: ['admin'],
            confirm: { title: 'Delete this player with all progress?', description: 'The last player of an account stays.' },
            handler: async ({ id }: { id: string }) => ({ deleted: await accounts.removeProfile(id) }),
          },
        ],
      }),
    },
    // Outside production, the package would otherwise believe a simple header.
    allowDevHeader: false,
    session: { ttlSeconds: SESSION_SECONDS, cookieSecure: config.https, cookieSameSite: 'Strict' },
    minPasswordLength: 12,
    // The password is changed in the settings of the server. A link would end up in the log.
    onResetRequest: () => {},
    logger: null,
    dashboard: {
      presets: { totals: false, recentUsers: false, segments: false },
      widgets: [
        {
          title: 'Settings and new accounts',
          render: 'list',
          data: async () => [{ title: 'Open /manage/', description: 'Change the address in the browser from /admin/ to /manage/' }],
        },
        { id: 'recovery-codes', title: 'New recovery codes', render: 'list', data: async () => issued.list() },
        {
          title: APP_NAME,
          render: 'kpi',
          data: async () => ({
            Rooms: matchMaker.stats.local.roomCount,
            'People in rooms': matchMaker.stats.local.ccu,
            'Memory in MB': Math.round(process.memoryUsage.rss() / 1024 / 1024),
            'Last backup': await lastBackup(),
            Version: APP_VERSION,
          }),
        },
      ],
    },
  });

  const app = express();
  app.disable('x-powered-by');
  app.use((_request, response, next) => {
    response.set({
      'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
    });
    next();
  });
  app.get('/', (_request, response) => response.redirect('/manage/'));
  app.use(createManagePage({ database: database as never, accounts, issued, saveConfig, metrics, saveMetrics }));
  app.use(panel as unknown as RequestHandler);
  app.use(monitor({ use: [admin.guard({ database: database as never })] }) as unknown as RequestHandler);
  return app;
}

/** Opens the panel on a port of its own, as soon as the database answers. */
export function startAdmin(config: AdminConfig, services: AdminServices): { stop(): Promise<void> } {
  let server: Server | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const start = async (): Promise<void> => {
    try {
      const app = await createAdminApp(config, services);
      if (stopped) return;
      server = (services.makeServer ?? createServer)().on('request', app);
      server.on('error', (error) => console.error(`The admin panel cannot be reached: ${error.message}`));
      server.listen(services.port, services.host);
    } catch (error) {
      console.error(`The admin panel cannot start yet: ${error instanceof Error ? error.name : 'unknown problem'}`);
      if (!stopped) timer = setTimeout(() => void start(), RETRY);
    }
  };
  void start();
  return {
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
    },
  };
}
