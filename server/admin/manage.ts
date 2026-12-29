import type { IncomingMessage, ServerResponse } from 'node:http';
import { admin } from '@colyseus/admin';
import { readSessionFromHeader } from '@colyseus/admin/auth/sessions';
import { createEndpoint, createRouter, toNodeHandler } from '@colyseus/core';
import type { GameDatabase } from '@colyseus/database';
import { ACCOUNT_KINDS, type AccountKind, type PublicConfig } from '../../src/net/accounts';
import { PRESET_LIMITS, readPresets, WEAPON_IDS, type WeaponPreset, type WeaponRules } from '../../src/weapons/weaponRules';
import { WEAPONS_BY_ID } from '../../src/weapons/weapons';
import { nameText } from '../../src/net/names';
import { levelOf } from '../../src/progress/progress';
import { AccountError, type Accounts } from '../accounts/Accounts';
import { readId, readUser } from '../accounts/api';
import { ConfigError, GUEST_CHOICES, SIGNUP_CHOICES } from '../config';
import { isSameSite } from '../origin';
import { html, page, POLICY, STYLE, type Markup } from './html';
import type { IssuedCodes } from './IssuedCodes';
import { METRICS_TOKEN, type Metrics, type MetricsSettings } from '../metrics';
import { API_PATH } from '../../src/net/accounts';
import { SERVER_PATH } from '../../src/net/protocol';

const PATH = '/manage';
const PAGE_SIZE = 25;

export interface ManageServices {
  database: GameDatabase;
  accounts: Accounts;
  issued: IssuedCodes;
  /** Writes the settings into the file. Throws if that is impossible. */
  saveConfig(config: PublicConfig): void;
  metrics?: Metrics;
  saveMetrics?(settings: MetricsSettings): void;
}

type Fields = Record<string, unknown>;

const KIND_TEXT: Record<AccountKind, [name: string, explanation: string]> = {
  family: ['Family', 'Managed by parents: a PIN, up to six players, limits for playing'],
  regular: ['Regular', 'One player, without a PIN and without limits'],
};
const SIGNUP_TEXT = { open: 'Everybody can create one', closed: 'Only here, by the administrator' };
const GUEST_TEXT = { all: 'Play alone and together', alone: 'Only play alone', none: 'Nothing' };

/** What can be reported after a change. The address only contains the key. */
const DONE: Record<string, string> = {
  saved: 'Saved. The settings are in force now.',
  created: 'The account has been created.',
  code: 'There is a new recovery code. The old one does not work any more.',
  'signed-out': 'Signed out everywhere.',
  'player-deleted': 'The player has been deleted.',
  deleted: 'The account has been deleted.',
};

const send = (text: string, status = 200): Response =>
  new Response(text, { status, headers: { 'content-type': 'text/html; charset=utf-8' } });

/** Loading the page again afterwards does not repeat the change. */
const go = (to: string, done?: string): Response =>
  new Response(null, { status: 303, headers: { location: `${PATH}${to}${done ? `?done=${done}` : ''}` } });

function oneOf<T extends string>(options: readonly T[], value: unknown): T {
  const found = options.find((option) => option === value);
  if (!found) throw new AccountError(400, 'Please choose one of the options.');
  return found;
}

function radios<T extends string>(name: string, title: string, options: readonly T[], texts: Record<T, string>, chosen: T): Markup {
  return html`<fieldset><legend>${title}</legend>${options.map(
    (id) => html`<label><input type="radio" name="${name}" value="${id}" ${id === chosen && html`checked`}> ${texts[id]}</label>`,
  )}</fieldset>`;
}

/** Forms for the settings and accounts, behind the same sign-in as the panel. */
export function createManagePage({ database, accounts, issued, saveConfig, metrics, saveMetrics }: ManageServices) {
  const notes = (done: unknown, problem?: string): Markup => {
    const text = typeof done === 'string' && Object.hasOwn(DONE, done) ? DONE[done]! : null;
    return html`${problem ? html`<p class="problem" role="alert">${problem}</p>` : text && html`<p class="done" role="status">${text}</p>`}
${issued.list().map(
      ({ title, description }) => html`<div class="code">Recovery code for <strong>${title}</strong>: <code>${description}</code>
<small>Shown for ten minutes. In the game: <em>Sign in</em>, then <em>Forgot the password?</em>. There the owner chooses a password and, for a family, a PIN. The code works once.</small></div>`,
    )}`;
  };

  const settingsForm = ({ accounts: kinds, signup, guests, parentalControls, progression, lockItems, customNames }: PublicConfig): Markup => html`<section>
<h2>Settings</h2>
<form method="post" action="${PATH}/settings">
<fieldset><legend>New accounts can be</legend>${ACCOUNT_KINDS.map(
    (kind) => html`<label><input type="checkbox" name="${kind}" ${kinds.includes(kind) && html`checked`}> ${KIND_TEXT[kind][0]}<small>${KIND_TEXT[kind][1]}</small></label>`,
  )}<small>Existing accounts stay as they are.</small></fieldset>
${radios('signup', 'Who can create accounts', SIGNUP_CHOICES, SIGNUP_TEXT, signup)}
${radios('guests', 'Without an account, people can', GUEST_CHOICES, GUEST_TEXT, guests)}
<p><small>A child can sign out to avoid the parents' limits, unless the answer is "Nothing". Open rooms are not interrupted. Parents' own limits are checked again before every match.</small></p>
<fieldset><legend>Parental controls</legend><label><input type="checkbox" name="parentalControls" ${parentalControls && html`checked`}> PIN and limits for family accounts</label></fieldset>
<fieldset><legend>Progression</legend><label><input type="checkbox" name="progression" ${progression && html`checked`}> Matches bring points, levels and stickers</label><label><input type="checkbox" name="lockItems" ${lockItems && html`checked`}> Some things to wear have to be earned<small>Only counts with points, levels and stickers.</small></label></fieldset>
<fieldset><legend>Names</legend><label><input type="checkbox" name="customNames" ${customNames && html`checked`}> Players can type their own name<small>Others see it in rooms. There is no filter for words.</small></label></fieldset>
<button class="main">Save</button>
</form></section>`;

  const metricsForm = ({ enabled, token }: MetricsSettings): Markup => html`<section>
<h2>Monitoring</h2>
<form method="post" action="${PATH}/metrics">
<fieldset><legend>Prometheus</legend><label><input type="checkbox" name="metricsEnabled" ${enabled && html`checked`}> Metrics at ${SERVER_PATH}${API_PATH}/metrics<small>Numbers of rooms, players and accounts. No names.</small></label></fieldset>
<p><label>Token, 16 characters or more <input type="password" name="token" maxlength="200" autocomplete="new-password"></label>
<small>${token ? 'A token is set. Leave empty to keep it.' : 'No token is set: while metrics are on, anyone who can reach the game can read them.'}</small></p>
${token && html`<p><label><input type="checkbox" name="removeToken"> Remove the token</label></p>`}
<button class="main">Save monitoring</button>
</form></section>`;

  /** One row for each preset, and an empty one for another. Without scripts, each new one needs its own saving. */
  const weaponsForm = ({ ownChoice, presets }: WeaponRules): Markup => {
    const rows: Array<WeaponPreset | null> = presets.length < PRESET_LIMITS.count ? [...presets, null] : [...presets];
    return html`<section>
<h2>Weapons</h2>
<form method="post" action="${PATH}/weapons">
<fieldset><legend>Own choice</legend><label><input type="checkbox" name="ownChoice" ${ownChoice && html`checked`}> Players may also choose single weapons</label></fieldset>
<p>Whoever starts a match chooses one of these presets.</p>
${rows.map(
      (preset, i) => html`<fieldset class="preset"><legend>${preset ? preset.name : 'New preset'}</legend>
<div class="row"><label>Name <input type="text" name="name-${i}" value="${preset?.name ?? ''}" maxlength="${PRESET_LIMITS.name}" autocomplete="off"></label>
${preset && html`<label><input type="radio" name="first" value="${i}" ${i === 0 && html`checked`}> Used until somebody chooses</label>
<label><input type="checkbox" name="delete-${i}"> Delete</label>`}</div>
<div class="ticks">${WEAPON_IDS.map(
        (id) => html`<label><input type="checkbox" name="${id}-${i}" ${(preset?.weapons.includes(id) ?? false) && html`checked`}> ${WEAPONS_BY_ID.get(id)!.name}</label>`,
      )}</div></fieldset>`,
    )}
<p><small>Counts for new matches. Territory Control always has the Paint Blaster, too. Matches alone run on the player's own device, where the server cannot check the weapons.</small></p>
<button class="main">Save weapons</button>
</form></section>`;
  };

  const mainPage = async (query: Fields, problem?: string, status = 200): Promise<Response> => {
    const search = typeof query.search === 'string' ? query.search.trim().toLowerCase().slice(0, 40) : '';
    const wanted = Math.min(1_000_000, Math.max(1, Math.floor(Number(query.page)) || 1));
    const { rows, total } = await accounts.store.list(search, (wanted - 1) * PAGE_SIZE, PAGE_SIZE);
    const link = (to: number, text: string): Markup => html`<a href="${PATH}/?${new URLSearchParams({ search, page: String(to) }).toString()}">${text}</a> `;
    const { config } = accounts;
    const accountList = html`<section><h2>Accounts (${total})</h2>
<form class="row" method="get" action="${PATH}/"><label>User name <input type="search" name="search" value="${search}" maxlength="40"></label><button>Search</button></form>
<table><thead><tr><th>User name</th><th>Type</th><th>Players</th></tr></thead><tbody>${rows.map(
      ({ id, user, kind, players }) => html`<tr><td><a href="${PATH}/accounts/${id}">${user}</a></td><td>${KIND_TEXT[kind][0]}</td><td>${players}</td></tr>`,
    )}</tbody></table>
<p>${wanted > 1 && link(wanted - 1, 'Back')}${wanted * PAGE_SIZE < total && link(wanted + 1, 'More')}</p></section>`;
    const newAccount = html`<section><h2>New account</h2>
<form method="post" action="${PATH}/accounts">
<p><label>Made-up user name <input type="text" name="user" required minlength="3" maxlength="20" autocomplete="off" autocapitalize="none"></label></p>
${radios('kind', 'Type', config.accounts, { family: KIND_TEXT.family.join(': '), regular: KIND_TEXT.regular.join(': ') }, config.accounts[0]!)}
<button class="main">Create account</button>
<small>You get a recovery code to pass on. With it, the owner chooses the password.</small>
</form></section>`;
    return send(page('Administration', notes(query.done, problem), settingsForm(config), weaponsForm(config.weapons), metrics ? metricsForm(metrics.settings) : html``, accountList, newAccount), status);
  };

  const accountPage = async (id: string, query: Fields, problem?: string, status = 200): Promise<Response> => {
    const account = await accounts.store.account(readId(id));
    if (!account) return mainPage({}, 'This account does not exist.', 404);
    const players = await accounts.store.profiles(account.id);
    const act = (action: string, text: string): Markup =>
      html`<form method="post" action="${PATH}/accounts/${account.id}/${action}"><button>${text}</button></form>`;
    return send(
      page(
        account.user,
        notes(query.done, problem),
        html`<section><h1>${account.user}</h1><p>${KIND_TEXT[account.kind].join(': ')}</p>
<div class="row">${act('code', 'New recovery code')}${act('sign-out', 'Sign out everywhere')}</div>
<small>A new recovery code is for somebody who has lost the password and the old code. Make sure that it really is the owner who asks.</small></section>
<section><h2>Players</h2><table><thead><tr><th>Name</th><th>Level</th><th></th></tr></thead><tbody>${players.map(
          (player) => html`<tr><td>${nameText(player.name)}</td><td>${levelOf(player.progress.xp)}</td><td>${
            players.length > 1 &&
            html`<form method="post" action="${PATH}/accounts/${account.id}/delete-player"><input type="hidden" name="player" value="${player.id}"><label><input type="checkbox" name="sure" required> Yes, delete ${nameText(player.name)}</label><button class="danger" aria-label="Delete with all progress: ${nameText(player.name)}">Delete with all progress</button></form>`
          }</td></tr>`,
        )}</tbody></table></section>
<section><h2>Delete the account</h2><form method="post" action="${PATH}/accounts/${account.id}/delete">
<p>This deletes all players and their progress, and cannot be undone.</p>
<div class="row"><label>Type the user name to confirm <input type="text" name="confirm" required autocomplete="off" autocapitalize="none"></label><button class="danger">Delete account</button></div></form></section>`,
      ),
      status,
    );
  };

  /** Writes into the log of the panel. A problem with that does not undo the change. */
  const log = async (cookie: string | null, action: 'create' | 'update' | 'delete' | 'custom', resource: string, targetId: string | null, payload: unknown) => {
    const operatorId = (await readSessionFromHeader(cookie))?.userId ?? null;
    await database.audit.record({ operatorId, action, resource, targetId, payload }).catch(() => {});
  };

  const cannotSave = (error: unknown): AccountError => {
    const reason = error instanceof ConfigError ? error.message : ((error as NodeJS.ErrnoException).code ?? 'unknown problem');
    return new AccountError(409, `Nothing was changed, because the file with the settings cannot be saved: ${reason}`);
  };

  const saveMonitoring = async (fields: Fields, cookie: string | null): Promise<Response> => {
    if (!metrics || !saveMetrics) throw new AccountError(404, 'There is no monitoring here.');
    const typed = String(fields.token ?? '');
    if (typed && !METRICS_TOKEN.test(typed)) throw new AccountError(400, 'Nothing was changed. The token needs 16 to 200 characters without spaces.');
    const before = metrics.settings;
    const settings: MetricsSettings = { enabled: fields.metricsEnabled === 'on', token: typed || (fields.removeToken === 'on' ? null : before.token) };
    try {
      saveMetrics(settings);
    } catch (error) {
      throw cannotSave(error);
    }
    metrics.settings = settings;
    // Only whether there is a token: the log must not have it.
    const logged = ({ enabled, token }: MetricsSettings) => ({ enabled, token: token !== null });
    await log(cookie, 'update', 'settings', null, { before: logged(before), after: logged(settings) });
    return go('/', 'saved');
  };

  /** Puts the settings in force, but only if they are in the file, too. */
  const store = async (config: PublicConfig, cookie: string | null): Promise<Response> => {
    const before = accounts.config;
    try {
      saveConfig(config);
    } catch (error) {
      throw cannotSave(error);
    }
    accounts.configure(config);
    await log(cookie, 'update', 'settings', null, { before, after: config });
    return go('/', 'saved');
  };

  const saveWeapons = async (fields: Fields, cookie: string | null): Promise<Response> => {
    const presets = Array.from({ length: PRESET_LIMITS.count }, (_, i) => ({
      i,
      name: String(fields[`name-${i}`] ?? '').trim(),
      weapons: WEAPON_IDS.filter((id) => fields[`${id}-${i}`] === 'on'),
    }))
      .filter(({ i, name, weapons }) => fields[`delete-${i}`] !== 'on' && (name || weapons.length > 0))
      .sort((a, b) => Number(String(b.i) === fields.first) - Number(String(a.i) === fields.first))
      .map(({ name, weapons }) => ({ name, weapons }));
    let checked: readonly WeaponPreset[];
    try {
      checked = readPresets(presets);
    } catch (error) {
      throw new AccountError(400, `Nothing was changed. ${(error as Error).message}.`);
    }
    return store({ ...accounts.config, weapons: { ownChoice: fields.ownChoice === 'on', presets: checked } }, cookie);
  };

  const saveSettings = async (fields: Fields, cookie: string | null): Promise<Response> => {
    const config: PublicConfig = {
      ...accounts.config,
      accounts: ACCOUNT_KINDS.filter((kind) => fields[kind] === 'on'),
      signup: oneOf(SIGNUP_CHOICES, fields.signup),
      guests: oneOf(GUEST_CHOICES, fields.guests),
      parentalControls: fields.parentalControls === 'on',
      progression: fields.progression === 'on',
      lockItems: fields.lockItems === 'on',
      customNames: fields.customNames === 'on',
    };
    if (config.accounts.length === 0) throw new AccountError(400, 'Please allow at least one type of account.');
    return store(config, cookie);
  };

  const createAccount = async (fields: Fields, cookie: string | null): Promise<Response> => {
    const user = readUser(fields.user);
    const kind = oneOf(ACCOUNT_KINDS, fields.kind);
    const { id, recoveryCode } = await accounts.createFor(user, kind);
    issued.add(user, recoveryCode);
    // No names in the log: they would stay there after the account has been deleted.
    await log(cookie, 'create', 'accounts', id, { kind });
    return go(`/accounts/${id}`, 'created');
  };

  const changeAccount = async (id: string, action: string, fields: Fields, cookie: string | null): Promise<Response> => {
    const account = await accounts.store.account(readId(id));
    if (!account) throw new AccountError(404, 'This account does not exist.');
    const here = `/accounts/${id}`;
    switch (action) {
      case 'code':
        issued.add(account.user, await accounts.issueRecoveryCode(id));
        await log(cookie, 'custom', 'accounts', id, { name: 'new_recovery_code' });
        return go(here, 'code');
      case 'sign-out':
        await accounts.signOutEverywhere(id);
        await log(cookie, 'custom', 'accounts', id, { name: 'sign_out' });
        return go(here, 'signed-out');
      case 'delete-player': {
        const player = readId(fields.player);
        if (fields.sure !== 'on') throw new AccountError(400, 'Nothing was deleted. Please tick the box to confirm.');
        const isOwn = (await accounts.store.profile(player))?.accountId === id;
        if (!isOwn || !(await accounts.removeProfile(player))) throw new AccountError(409, 'This player cannot be deleted.');
        await log(cookie, 'delete', 'profiles', player, { account: id });
        return go(here, 'player-deleted');
      }
      case 'delete':
        if (String(fields.confirm).trim().toLowerCase() !== account.user) {
          throw new AccountError(400, 'Nothing was deleted, because this is not the user name.');
        }
        await accounts.store.deleteAccount(id);
        issued.forget(account.user);
        await log(cookie, 'delete', 'accounts', id, null);
        return go('/', 'deleted');
      default:
        throw new AccountError(404, 'There is nothing here.');
    }
  };

  /** Refusals are shown on the page where they belong. */
  const answer = async (work: () => Promise<Response>, where: (problem: string, status: number) => Promise<Response>): Promise<Response> => {
    try {
      try {
        return await work();
      } catch (error) {
        if (error instanceof AccountError) return await where(error.message, error.status);
        throw error;
      }
    } catch (error) {
      console.error(`The administration page has a problem: ${error instanceof Error ? error.name : 'unknown'}`);
      return send(page('Problem', html`<p class="problem" role="alert">This does not work at the moment. Please try again later.</p>`), 503);
    }
  };

  const onMain = (problem: string, status: number): Promise<Response> => mainPage({}, problem, status);
  const use = [admin.guard({ database })];
  const form = { method: 'POST', use } as const;

  /** Other websites, and pages on other ports, cannot send these forms. */
  const change = (headers: Headers | undefined, work: () => Promise<Response>, where = onMain): Promise<Response> =>
    answer(async () => {
      if (!headers?.has('origin') || !isSameSite(headers)) throw new AccountError(403, 'Not from this website');
      return work();
    }, where);

  const router = createRouter({
    'manage-main': createEndpoint(`${PATH}/`, { method: 'GET', use }, async ({ query }) =>
      answer(() => mainPage((query ?? {}) as Fields), onMain),
    ),
    'manage-account': createEndpoint(`${PATH}/accounts/:id`, { method: 'GET', use }, async ({ params, query }) =>
      answer(() => accountPage(params.id, (query ?? {}) as Fields), onMain),
    ),
    'manage-settings': createEndpoint(`${PATH}/settings`, form, async ({ body, headers }) =>
      change(headers, () => saveSettings((body ?? {}) as Fields, headers!.get('cookie'))),
    ),
    'manage-weapons': createEndpoint(`${PATH}/weapons`, form, async ({ body, headers }) =>
      change(headers, () => saveWeapons((body ?? {}) as Fields, headers!.get('cookie'))),
    ),
    'manage-metrics': createEndpoint(`${PATH}/metrics`, form, async ({ body, headers }) =>
      change(headers, () => saveMonitoring((body ?? {}) as Fields, headers!.get('cookie'))),
    ),
    'manage-create': createEndpoint(`${PATH}/accounts`, form, async ({ body, headers }) =>
      change(headers, () => createAccount((body ?? {}) as Fields, headers!.get('cookie'))),
    ),
    'manage-change': createEndpoint(`${PATH}/accounts/:id/:action`, form, async ({ params, body, headers }) =>
      change(
        headers,
        () => changeAccount(params.id, params.action, (body ?? {}) as Fields, headers!.get('cookie')),
        (problem, status) => accountPage(params.id, {}, problem, status),
      ),
    ),
    // After signing in again, the browser asks for the address of a form.
    'manage-other': createEndpoint(`${PATH}/**:rest`, { method: 'GET', use }, async () => go('/')),
  });
  const handle = toNodeHandler(router.handler);

  return (request: IncomingMessage, response: ServerResponse, next: () => void): void => {
    const path = (request.url ?? '').split('?')[0]!;
    if (path !== PATH && !path.startsWith(`${PATH}/`)) return next();
    response.setHeader('Content-Security-Policy', POLICY);
    // With "no-referrer", browsers would not tell where a form comes from.
    response.setHeader('Referrer-Policy', 'same-origin');
    if (path === PATH) {
      response.writeHead(302, { location: `${PATH}/` }).end();
    } else if (path === `${PATH}/style.css`) {
      response.writeHead(200, { 'content-type': 'text/css' }).end(STYLE);
    } else {
      void handle(request, response);
    }
  };
}
