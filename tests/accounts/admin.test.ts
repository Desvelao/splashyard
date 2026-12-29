import { Metrics, NO_METRICS } from '../../server/metrics';
import { DEFAULT_WEAPON_RULES } from '../../src/weapons/weaponRules';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Accounts } from '../../server/accounts/Accounts';
import { PgStore } from '../../server/accounts/PgStore';
import { SqliteStore } from '../../server/accounts/SqliteStore';
import { createAdminApp } from '../../server/admin/createAdmin';
import type { PanelStore } from '../../server/admin/panelDatabase';
import { createGameServer } from '../../server/createServer';
import { DEFAULT_LOOK } from '../../src/characters/CharacterLook';
import type { PublicConfig } from '../../src/net/accounts';

const databaseUrl = process.env.TEST_DATABASE_URL;
const EMAIL = 'boss@toys.example';
const PASSWORD = 'a very long password';
const CONFIG: PublicConfig = { accounts: ['family', 'regular'], signup: 'open', guests: 'alone', parentalControls: true, progression: true, lockItems: true, customNames: false, weapons: DEFAULT_WEAPON_RULES };
const SECRETS = /password_hash|pin_hash|recovery_hash|token_hash|passwordHash/i;

const folder = mkdtempSync(join(tmpdir(), 'panel-'));
afterAll(() => rmSync(folder, { recursive: true }));
const stores: Array<[name: string, port: number, open: () => PanelStore | Promise<PanelStore>]> = [
  ['a file', 26_991, () => SqliteStore.open({ file: join(folder, 'accounts.sqlite'), passwordFile: join(folder, 'database.password') })],
];
if (databaseUrl) stores.push(['PostgreSQL', 26_990, () => new PgStore(databaseUrl)]);
else it.skip('the panel with PostgreSQL needs TEST_DATABASE_URL', () => {});

/** What a database answers, whichever it is. */
const rowsOf = async (store: PanelStore, text: string): Promise<Array<Record<string, unknown>>> =>
  store instanceof SqliteStore ? store.database.prepare(text).all() as Array<Record<string, unknown>> : (await store.pool.query(text)).rows;

describe.each(stores)('the admin panel with %s', (_name, GAME_PORT, openStore) => {
  let store: PanelStore;
  let accounts: Accounts;
  let server: Server;
  let game: ReturnType<typeof createGameServer>;
  let address = '';
  let cookie = '';
  let save: (config: PublicConfig) => void = () => {};
  let metrics: Metrics;

  const open = async (password: string): Promise<void> => {
    const app = await createAdminApp(
      { email: EMAIL, password, https: false },
      { store, accounts, saveConfig: (config) => save(config), metrics, saveMetrics: () => {} },
    );
    server = await new Promise<Server>((resolve) => {
      const opened = app.listen(0, () => resolve(opened));
    });
    address = `http://localhost:${(server.address() as AddressInfo).port}`;
  };
  const call = (path: string, { method = 'GET', body, headers = {} }: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) =>
    fetch(address + path, {
      method,
      redirect: 'manual',
      headers: { 'content-type': 'application/json', ...(cookie && { cookie }), ...headers },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  const signIn = async (password: string): Promise<Response> => {
    const response = await call('/admin-api/auth/login', { method: 'POST', body: { email: EMAIL, password } });
    if (response.ok) cookie = response.headers.get('set-cookie')!.split(';')[0]!;
    return response;
  };
  const signUp = async () => {
    const user = `a${randomUUID().slice(0, 12)}`;
    const { account, token } = await accounts.signUp('family', user, 'splash splash', '2468', [0, 0], DEFAULT_LOOK);
    return { user, token, id: (await store.accountOf(user))!.id, profile: account.profiles[0]!.id };
  };

  beforeAll(async () => {
    store = await openStore();
    accounts = new Accounts(store, CONFIG);
    metrics = new Metrics(NO_METRICS, store);
    game = createGameServer({ accounts });
    await game.listen(GAME_PORT);
    await open(PASSWORD);
  });
  afterAll(async () => {
    server.close();
    await game.gracefullyShutdown(false);
    await store.close();
  });

  const PRIVATE = [
    '/admin-api', '/admin-api/accounts', '/admin-api/profiles', '/admin-api/adminAudit', '/admin-api/rooms',
    '/admin-api/_dashboard', '/monitor/', '/monitor/api', '/monitor/api/room?roomId=x',
    '/monitor/api/room/call?roomId=x&method=disconnect&args=[]',
  ];

  it('shows nothing to strangers', async () => {
    cookie = '';
    const { id } = await signUp();
    const admin = (await rowsOf(store, 'SELECT id FROM colyseus_users'))[0]!.id as string;
    const tries: Array<Record<string, string>> = [{}, { 'x-user-id': admin }, { cookie: 'colyseus_admin_session=invented' }];
    for (const headers of tries) {
      for (const path of PRIVATE) {
        expect((await call(path, { headers })).status, `${path} ${JSON.stringify(headers)}`).toBe(401);
      }
      expect((await call(`/admin-api/accounts/${id}`, { method: 'DELETE', headers })).status).toBe(401);
      const action = { method: 'POST', body: { id }, headers };
      expect((await call('/admin-api/accounts/_action/new_recovery_code', action)).status).toBe(401);
    }
    expect(await store.account(id)).not.toBeNull();
  });

  it('cannot be taken over by the first visitor', async () => {
    cookie = '';
    const body = { email: 'me@evil.example', password: 'another long password' };
    expect((await call('/admin-api/auth/bootstrap', { method: 'POST', body })).status).toBe(403);
    expect(await (await call('/admin-api/auth/status')).json()).toMatchObject({ needsBootstrap: false, authenticated: false });
    expect((await signIn('wrong password')).status).toBe(401);
  });

  it('lists accounts and players without anything secret', async () => {
    const { user, id, profile } = await signUp();
    const response = await signIn(PASSWORD);
    expect(response.headers.get('set-cookie')).toMatch(/HttpOnly.*SameSite=Strict/);
    const list = await (await call(`/admin-api/accounts?user_name=${user}`)).text();
    expect(list).toContain(user);
    const answers = [
      list,
      await (await call('/admin-api')).text(),
      await (await call(`/admin-api/accounts/${id}`)).text(),
      await (await call(`/admin-api/profiles/${profile}`)).text(),
    ];
    for (const answer of answers) expect(answer).not.toMatch(SECRETS);
    for (const table of ['sessions', 'users', 'migrations', 'roles']) {
      expect((await call(`/admin-api/${table}`)).status, table).toBe(404);
    }
    for (const path of PRIVATE.slice(0, 8)) expect((await call(path)).status, path).toBeLessThan(400);
  });

  it('can delete accounts, but not edit anything', async () => {
    const { id, profile, token } = await signUp();
    await signIn(PASSWORD);
    for (const method of ['PUT', 'PATCH']) {
      expect((await call(`/admin-api/accounts/${id}`, { method, body: { user_name: 'x' } })).status).toBe(403);
      expect((await call(`/admin-api/profiles/${profile}`, { method, body: { progress: {} } })).status).toBe(403);
    }
    expect((await call('/admin-api/accounts', { method: 'POST', body: { user_name: 'x' } })).status).toBe(403);
    expect((await call(`/admin-api/profiles/${profile}`, { method: 'DELETE' })).status).toBe(403);
    expect((await call(`/admin-api/accounts/${id}`, { method: 'DELETE' })).ok).toBe(true);
    expect(await store.profile(profile)).toBeNull();
    expect(await accounts.find(token)).toBeNull();
  });

  it('issues recovery codes that work once and are not written down', async () => {
    const { user, id, token } = await signUp();
    for (let i = 0; i < 6; i++) await accounts.signIn(user, 'forgotten').catch(() => {});
    await signIn(PASSWORD);
    expect((await call('/admin-api/accounts/_action/new_recovery_code', { method: 'POST', body: { id } })).status).toBe(200);
    // The panel shows it on its first page.
    const dashboard = await (await call('/admin-api/_dashboard')).text();
    expect(dashboard).toContain(user);
    const code = /[A-Z0-9]{4}(-[A-Z0-9]{4}){3}/.exec(dashboard)![0];
    const log = JSON.stringify(await rowsOf(store, 'SELECT * FROM colyseus_admin_audit'));
    expect(log).toContain('new_recovery_code');
    expect(log).not.toContain(code);
    await accounts.recover(user, code, 'brand new password', '1357');
    await expect(accounts.recover(user, code, 'brand new password', null)).rejects.toThrow('wrong');
    expect(await accounts.find(token)).toBeNull();
  });

  it('signs people out and deletes players, but not the last one', async () => {
    const { id, token, profile } = await signUp();
    await signIn(PASSWORD);
    await call('/admin-api/accounts/_action/sign_out', { method: 'POST', body: { id } });
    expect(await accounts.find(token)).toBeNull();
    const remove = async (player: string) => {
      const answer = await call('/admin-api/profiles/_action/delete_player', { method: 'POST', body: { id: player } });
      return ((await answer.json()) as { result: { deleted: boolean } }).result.deleted;
    };
    expect(await remove(profile)).toBe(false);
    await accounts.addProfile((await store.account(id))!, [3, 3], DEFAULT_LOOK, '2468');
    expect(await remove(profile)).toBe(true);
  });

  it('follows a new password in the settings', async () => {
    await signIn(PASSWORD);
    const old = cookie;
    server.close();
    await open('a completely new password');
    expect((await call('/admin-api/accounts', { headers: { cookie: old } })).status).toBe(401);
    expect((await signIn(PASSWORD)).status).toBe(401);
    expect((await signIn('a completely new password')).status).toBe(200);
    expect((await call('/admin-api/accounts')).status).toBe(200);
  });

  describe('the page for settings and accounts', () => {
    const FORM = { signup: 'open', guests: 'alone', family: 'on', regular: 'on', parentalControls: 'on', progression: 'on', lockItems: 'on' };
    const submit = (path: string, fields: Record<string, string> = {}, headers: Record<string, string> = {}) =>
      fetch(address + path, {
        method: 'POST',
        redirect: 'manual',
        headers: { cookie, origin: address, ...headers },
        body: new URLSearchParams(fields),
      });
    const read = async (path = '/manage/') => (await call(path)).text();
    const CODE = /[A-Z0-9]{4}(-[A-Z0-9]{4}){3}/;

    beforeAll(() => signIn('a completely new password'));

    it('is only for the administrator, who comes back after signing in', async () => {
      const { id } = await signUp();
      const mine = cookie;
      cookie = '';
      for (const path of ['/manage/', `/manage/accounts/${id}`, '/manage/other']) {
        expect((await call(path)).status, path).toBe(401);
        const visit = await call(path, { headers: { accept: 'text/html' } });
        expect(visit.status).toBe(302);
        expect(visit.headers.get('location')).toBe(`/admin/?next=${encodeURIComponent(path)}`);
      }
      for (const path of ['/manage/settings', '/manage/weapons', '/manage/accounts', `/manage/accounts/${id}/delete`, `/manage/accounts/${id}/code`]) {
        expect((await submit(path, FORM)).status, path).toBe(401);
      }
      cookie = mine;
      const response = await call('/manage/');
      expect(response.status).toBe(200);
      expect(response.headers.get('content-security-policy')).toContain("default-src 'none'");
      expect(response.headers.get('referrer-policy')).toBe('same-origin');
      expect((await call('/')).headers.get('location')).toBe('/manage/');
    });

    it('refuses forms of other websites', async () => {
      const { id, user } = await signUp();
      for (const origin of ['http://evil.example', 'null', `http://localhost:${GAME_PORT}`]) {
        expect((await submit(`/manage/accounts/${id}/delete`, { confirm: user }, { origin })).status, origin).toBe(403);
      }
      const bare = await fetch(`${address}/manage/accounts/${id}/delete`, {
        method: 'POST',
        headers: { cookie },
        body: new URLSearchParams({ confirm: user }),
      });
      expect(bare.status).toBe(403);
      expect(await store.account(id)).not.toBeNull();
    });

    it('changes the settings at once, but only if they can be saved', async () => {
      const saved: PublicConfig[] = [];
      save = (config) => saved.push(config);
      const strict = { signup: 'closed', guests: 'none', regular: 'on', customNames: 'on' };
      const wanted = { accounts: ['regular'], signup: 'closed', guests: 'none', parentalControls: false, progression: false, lockItems: false, customNames: true, weapons: DEFAULT_WEAPON_RULES };
      const answer = await submit('/manage/settings', strict);
      expect([answer.status, answer.headers.get('location')]).toEqual([303, '/manage/?done=saved']);
      expect(saved).toEqual([wanted]);
      expect(accounts.config).toEqual(wanted);
      const page = await read('/manage/?done=saved');
      expect(page).toContain('in force now');
      expect(page).toMatch(/name="guests" value="none" checked/);
      expect(page).not.toMatch(/name="family" checked/);

      expect((await submit('/manage/settings', { signup: 'open', guests: 'all' })).status).toBe(400);
      expect((await submit('/manage/settings', { ...FORM, guests: 'some' })).status).toBe(400);
      save = () => {
        throw Object.assign(new Error('no'), { code: 'EACCES' });
      };
      const refused = await submit('/manage/settings', FORM);
      expect(refused.status).toBe(409);
      expect(await refused.text()).toContain('cannot be saved: EACCES');
      expect(accounts.config).toEqual(wanted);
      save = () => {};
      await submit('/manage/settings', FORM);
      expect(accounts.config).toEqual(CONFIG);
    });

    it('switches metrics on, and never shows the token', async () => {
      expect((await submit('/manage/metrics', { metricsEnabled: 'on', token: 'short' })).status).toBe(400);
      expect(metrics.settings).toEqual(NO_METRICS);
      const token = 'a-secret-token-123456';
      expect((await submit('/manage/metrics', { metricsEnabled: 'on', token })).status).toBe(303);
      expect(metrics.settings).toEqual({ enabled: true, token });
      const page = await read();
      expect(page).toContain('A token is set');
      expect(page).not.toContain(token);
      // Empty keeps it.
      await submit('/manage/metrics', { metricsEnabled: 'on', token: '' });
      expect(metrics.settings.token).toBe(token);
      await submit('/manage/metrics', { removeToken: 'on' });
      expect(metrics.settings).toEqual(NO_METRICS);
    });

    it('counts the accounts by type, and the players', async () => {
      const before = await store.counts();
      await signUp();
      const after = await store.counts();
      expect(after.profiles).toBe(before.profiles + 1);
      expect(after.accounts.family + after.accounts.regular).toBe(before.accounts.family + before.accounts.regular + 1);
    });

    it('changes the presets of weapons', async () => {
      const saved: PublicConfig[] = [];
      save = (config) => saved.push(config);
      const preset = (i: number, name: string, ...weapons: string[]) => ({ [`name-${i}`]: name, ...Object.fromEntries(weapons.map((id) => [`${id}-${i}`, 'on'])) });
      const answer = await submit('/manage/weapons', {
        ...preset(0, 'Everything', 'water-gun'), 'delete-0': 'on',
        ...preset(1, 'Water <b>', 'water-gun', 'water-balloon'),
        ...preset(2, 'Sling', 'slingshot'), first: '2',
        ...preset(3, ''),
      });
      expect([answer.status, answer.headers.get('location')]).toEqual([303, '/manage/?done=saved']);
      const weapons = { ownChoice: false, presets: [{ name: 'Sling', weapons: ['slingshot'] }, { name: 'Water <b>', weapons: ['water-gun', 'water-balloon'] }] };
      expect(accounts.config).toEqual({ ...CONFIG, weapons });
      expect(saved).toEqual([{ ...CONFIG, weapons }]);
      const page = await read('/manage/');
      expect(page).toContain('Water &lt;b&gt;');
      expect(page).not.toContain('Water <b>');
      expect(page).toMatch(/name="slingshot-0" checked/);
      // The other form keeps them.
      await submit('/manage/settings', FORM);
      expect(accounts.config.weapons).toEqual(weapons);

      for (const bad of [{}, preset(0, 'A'), preset(0, '', 'slingshot'), { ...preset(0, 'A', 'slingshot'), ...preset(1, 'a', 'slingshot') }]) {
        const refused = await submit('/manage/weapons', bad);
        expect(refused.status).toBe(400);
        expect(await refused.text()).toContain('Nothing was changed.');
      }
      expect((await submit('/manage/weapons', preset(0, 'A', 'slingshot'), { origin: 'http://evil.example' })).status).toBe(403);
      expect(accounts.config.weapons).toEqual(weapons);
      accounts.configure(CONFIG);
      save = () => {};
    });

    it('creates accounts whose owners choose the password', async () => {
      const user = `n${randomUUID().slice(0, 12)}`;
      const answer = await submit('/manage/accounts', { user: ` ${user.toUpperCase()} `, kind: 'regular' });
      expect(answer.status).toBe(303);
      const page = await read(answer.headers.get('location')!);
      expect(page).toContain(user);
      const code = new RegExp(`${user}</strong>: <code>(${CODE.source})`).exec(page)![1]!;
      const { account } = await accounts.recover(user, code, 'my own password', null);
      expect(account).toMatchObject({ kind: 'regular', hasPin: false });
      expect(await read(`/manage/?search=${user}`)).toMatch(new RegExp(`${user}</a></td><td>Regular</td><td>1<`));
      expect((await submit('/manage/accounts', { user, kind: 'regular' })).status).toBe(409);
      expect((await submit('/manage/accounts', { user: 'Anna Smith', kind: 'regular' })).status).toBe(400);
      const log = JSON.stringify(await rowsOf(store, 'SELECT * FROM colyseus_admin_audit'));
      // No names, which would stay after the account is gone.
      expect(log).not.toContain(user);
      expect(log).not.toContain(code);
    });

    it('looks after one account', async () => {
      const { id, user, token, profile } = await signUp();
      const other = await signUp();
      const path = `/manage/accounts/${id}`;
      const page = await read(path);
      expect(page).toContain(user);
      expect(page).not.toMatch(SECRETS);
      expect(page).not.toContain('scrypt');
      await submit(`${path}/sign-out`);
      expect(await accounts.find(token)).toBeNull();
      expect((await submit(`${path}/delete-player`, { player: profile, sure: 'on' })).status).toBe(409);
      await accounts.addProfile((await store.account(id))!, [3, 3], DEFAULT_LOOK, '2468');
      expect((await submit(`${path}/delete-player`, { player: other.profile, sure: 'on' })).status).toBe(409);
      // Not with one click.
      expect((await submit(`${path}/delete-player`, { player: profile })).status).toBe(400);
      expect(await store.profiles(id)).toHaveLength(2);
      expect((await submit(`${path}/delete-player`, { player: profile, sure: 'on' })).status).toBe(303);
      expect(await store.profiles(id)).toHaveLength(1);
      await submit(`${path}/code`);
      const code = new RegExp(`${user}</strong>: <code>(${CODE.source})`).exec(await read(path))![1]!;
      await accounts.recover(user, code, 'brand new password', null);
      expect((await submit(`${path}/delete`, { confirm: 'somebody' })).status).toBe(400);
      expect(await store.account(id)).not.toBeNull();
      expect((await submit(`${path}/delete`, { confirm: user })).headers.get('location')).toBe('/manage/?done=deleted');
      expect(await store.account(id)).toBeNull();
      expect((await call(path)).status).toBe(404);
      expect((await call('/manage/accounts/nonsense')).status).toBe(400);
      expect((await submit(`/manage/accounts/${other.id}/nonsense`)).status).toBe(404);
    });

    it('shows what is typed as text only', async () => {
      const page = await read(`/manage/?done=constructor&search=${encodeURIComponent('"><script>alert(1)</script>')}`);
      expect(page).toContain('&quot;&gt;&lt;script&gt;');
      expect(page).not.toContain('<script');
    });
  });

  it('is not part of the server that the game talks to', async () => {
    for (const path of [...PRIVATE, '/manage/']) {
      expect((await fetch(`http://localhost:${GAME_PORT}${path}`, { headers: { cookie } })).status, path).toBe(404);
    }
  });
});
