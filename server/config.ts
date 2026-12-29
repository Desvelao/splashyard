import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { isMap, isSeq, LineCounter, parseDocument, type Document } from 'yaml';
import { METRICS_TOKEN, type MetricsSettings } from './metrics';
import { ACCOUNT_KINDS, type PublicConfig } from '../src/net/accounts';
import { DEFAULT_WEAPON_RULES, readPresets, WEAPON_IDS, type WeaponRules } from '../src/weapons/weaponRules';

export interface AdminConfig {
  email: string;
  password: string;
  /** The panel is reached through HTTPS, so its cookie must never be sent without it. */
  https: boolean;
  /** Where the panel listens. Missing: as the installation has it. */
  host?: string;
  port?: number;
}

/** Where the game can be reached, and what else depends on the computer. Missing: as the installation has it. */
export interface NetworkConfig {
  host?: string;
  port?: number;
  /** Decides when a new day begins, such as Europe/Madrid. */
  timeZone?: string;
  /** Web servers in front, which may say for whom they ask. */
  gateways?: string[];
}

/** For installations without a web server in front. */
export interface HttpsConfig {
  /** PEM files. Paths that do not begin with / begin at the folder of the settings. */
  certificate: string;
  key: string;
  /** This port leads http:// to https://. */
  redirectPort: number | null;
}

export interface ServerSettings {
  config: PublicConfig;
  server: NetworkConfig;
  /** Null switches the panel off. That is the default. */
  admin: AdminConfig | null;
  /** Null means that connections are not encrypted here. That is the default. */
  https: HttpsConfig | null;
  metrics: MetricsSettings;
}

export const SIGNUP_CHOICES = ['open', 'closed'] as const;
export const GUEST_CHOICES = ['all', 'alone', 'none'] as const;

/** A mistake in the file, with an explanation that never contains the password. */
export class ConfigError extends Error {}

type Section = Record<string, unknown>;

/** A typing mistake must not quietly switch a protection off, so unknown names are refused, too. */
function section(value: unknown, name: string, keys: readonly string[]): Section {
  if (value === undefined || value === null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) throw new ConfigError(`${name} must contain settings`);
  for (const key of Object.keys(value)) {
    if (!keys.includes(key)) throw new ConfigError(`${name} has an unknown setting "${key}". Known are: ${keys.join(', ')}`);
  }
  return value as Section;
}

function choice<T extends string>(value: unknown, name: string, options: readonly T[], normal: T): T {
  if (value === undefined) return normal;
  const found = options.find((option) => option === value);
  if (!found) throw new ConfigError(`${name} must be one of: ${options.join(', ')}`);
  return found;
}

function flag(value: unknown, name: string, normal: boolean): boolean {
  if (value === undefined) return normal;
  if (typeof value !== 'boolean') throw new ConfigError(`${name} must be true or false`);
  return value;
}

function port(value: unknown, name: string): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 65_535) throw new ConfigError(`${name} must be a port, such as 8080`);
  return value as number;
}

/** A name or an address of a computer. */
const HOST_NAME = /^[0-9A-Za-z.:_-]+$/;

function host(value: unknown, name: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string' || !HOST_NAME.test(value)) throw new ConfigError(`${name} must be an address or a name, such as 127.0.0.1`);
  return value;
}

function timeZone(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  try {
    if (typeof value !== 'string' || !value) throw new RangeError();
    new Intl.DateTimeFormat('en', { timeZone: value });
    return value;
  } catch {
    throw new ConfigError('server.time_zone must be the name of a time zone, such as Europe/Madrid');
  }
}

/** Only what is set, so that the installation's own values count for the rest. */
const given = <T extends object>(values: T): T => Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)) as T;

function readNetwork(value: unknown): NetworkConfig {
  const all = section(value, 'server', ['host', 'port', 'time_zone', 'gateways']);
  const { gateways } = all;
  if (gateways !== undefined && gateways !== null && !Array.isArray(gateways)) throw new ConfigError('server.gateways must be a list, such as [127.0.0.1]');
  return given({
    host: host(all.host, 'server.host'),
    port: port(all.port, 'server.port'),
    timeZone: timeZone(all.time_zone),
    gateways: (gateways as unknown[] | undefined | null)?.map((one) => host(one, 'server.gateways')!),
  });
}

function readTypes(value: unknown): PublicConfig['accounts'] {
  if (value === undefined) return [...ACCOUNT_KINDS];
  const isKnown = (one: unknown): boolean => ACCOUNT_KINDS.some((kind) => kind === one);
  if (!Array.isArray(value) || value.length === 0 || !value.every(isKnown)) {
    throw new ConfigError(`accounts.types must be a list with at least one of: ${ACCOUNT_KINDS.join(', ')}`);
  }
  return ACCOUNT_KINDS.filter((kind) => value.includes(kind));
}

function readWeaponRules(value: unknown): WeaponRules {
  const { own_choice: ownChoice, presets } = section(value, 'weapons', ['own_choice', 'presets']);
  const rules = { ownChoice: flag(ownChoice, 'weapons.own_choice', DEFAULT_WEAPON_RULES.ownChoice) };
  if (presets === undefined) return { ...rules, presets: DEFAULT_WEAPON_RULES.presets };
  if (Array.isArray(presets)) for (const one of presets) section(one, 'weapons.presets', ['name', 'weapons']);
  try {
    return { ...rules, presets: readPresets(presets) };
  } catch (error) {
    throw new ConfigError(`weapons.presets: ${(error as Error).message}`);
  }
}

function readAdmin(value: unknown): AdminConfig | null {
  if (value === undefined || value === null) return null;
  const all = section(value, 'admin', ['email', 'password', 'https', 'host', 'port']);
  const { email, password, https } = all;
  if (typeof email !== 'string' || !email.includes('@')) {
    throw new ConfigError('admin.email must look like an e-mail address. It can be made up.');
  }
  if (typeof password !== 'string') throw new ConfigError('admin.password must be a text. Put it in quotes.');
  if (password.length < 12) throw new ConfigError('admin.password needs at least 12 characters');
  const where = given({ host: host(all.host, 'admin.host'), port: port(all.port, 'admin.port') });
  return { email: email.trim().toLowerCase(), password, https: flag(https, 'admin.https', false), ...where };
}

function readHttps(value: unknown): HttpsConfig | null {
  const all = section(value, 'https', ['enabled', 'certificate', 'key', 'redirect_port']);
  const { enabled, certificate, key } = all;
  for (const [name, path] of Object.entries({ certificate, key })) {
    if (path !== undefined && (typeof path !== 'string' || !path)) throw new ConfigError(`https.${name} must be the path of a file`);
  }
  const redirectPort = port(all.redirect_port, 'https.redirect_port');
  if (!flag(enabled, 'https.enabled', false)) {
    // Somebody who names a certificate wants to use it.
    if (enabled === undefined && (certificate || key)) throw new ConfigError('https.enabled is missing. It must be true or false');
    return null;
  }
  if (!certificate || !key) throw new ConfigError('https needs a certificate and a key');
  return { certificate: certificate as string, key: key as string, redirectPort: redirectPort ?? null };
}

function readMetrics(value: unknown): MetricsSettings {
  const { enabled, token } = section(value, 'metrics', ['enabled', 'token']);
  // The message must not contain it.
  if (token !== undefined && token !== null && (typeof token !== 'string' || !METRICS_TOKEN.test(token))) {
    throw new ConfigError('metrics.token needs 16 to 200 characters without spaces. Put it in quotes.');
  }
  return { enabled: flag(enabled, 'metrics.enabled', false), token: (token as string | undefined | null) ?? null };
}

function parse(text: string): Document {
  const lineCounter = new LineCounter();
  // The library's own messages quote the file, and with it perhaps the password.
  const document = parseDocument(text, { lineCounter, prettyErrors: false });
  const [error] = document.errors;
  if (error) throw new ConfigError(`Line ${lineCounter.linePos(error.pos[0]).line} is not valid YAML (${error.code})`);
  return document;
}

function read(document: Document): ServerSettings {
  const all = section(document.toJS(), 'The file', ['server', 'accounts', 'guests', 'progression', 'custom_names', 'weapons', 'admin', 'https', 'metrics']);
  const accounts = section(all.accounts, 'accounts', ['types', 'signup', 'parental_controls']);
  const progression = section(all.progression, 'progression', ['enabled', 'lock_items']);
  return {
    config: {
      accounts: readTypes(accounts.types),
      signup: choice(accounts.signup, 'accounts.signup', SIGNUP_CHOICES, 'open'),
      guests: choice(all.guests, 'guests', GUEST_CHOICES, 'all'),
      parentalControls: flag(accounts.parental_controls, 'accounts.parental_controls', true),
      progression: flag(progression.enabled, 'progression.enabled', true),
      lockItems: flag(progression.lock_items, 'progression.lock_items', false),
      customNames: flag(all.custom_names, 'custom_names', false),
      weapons: readWeaponRules(all.weapons),
    },
    server: readNetwork(all.server),
    admin: readAdmin(all.admin),
    https: readHttps(all.https),
    metrics: readMetrics(all.metrics),
  };
}

/** Reads the settings of whoever runs the server. Whatever is missing has its default. */
export const readSettings = (text: string): ServerSettings => read(parse(text));

/** Presets that stay the same keep their comments. */
function writeWeaponRules(document: Document, rules: WeaponRules, before: WeaponRules): void {
  if (!isMap(document.get('weapons', true))) document.set('weapons', document.createNode({}));
  document.setIn(['weapons', 'own_choice'], rules.ownChoice);
  if (JSON.stringify(rules.presets) === JSON.stringify(before.presets)) return;
  const old = document.getIn(['weapons', 'presets'], true);
  const nodes = rules.presets.map((preset) => {
    const same = before.presets.findIndex((one) => JSON.stringify(one) === JSON.stringify(preset));
    if (isSeq(old) && old.items[same]) return old.items[same];
    const { name, weapons } = preset;
    const list = weapons.length === WEAPON_IDS.length ? 'all' : document.createNode(weapons, { flow: true });
    return document.createNode({ name, weapons: list });
  });
  if (isSeq(old)) old.items = nodes;
  else document.setIn(['weapons', 'presets'], document.createNode(nodes));
}

/** Returns the text with other settings. Comments and the administrator stay as they are. */
export function changeSettings(text: string, config: PublicConfig): string {
  const document = parse(text);
  // Something wrong is not repaired quietly.
  const { weapons } = read(document).config;
  if (JSON.stringify(weapons) !== JSON.stringify(config.weapons)) writeWeaponRules(document, config.weapons, weapons);
  if (!isMap(document.get('accounts', true))) document.set('accounts', document.createNode({}));
  const types = document.getIn(['accounts', 'types'], true);
  if (isSeq(types)) types.items = config.accounts.map((kind) => document.createNode(kind));
  else document.setIn(['accounts', 'types'], document.createNode(config.accounts, { flow: true }));
  document.setIn(['accounts', 'signup'], config.signup);
  document.setIn(['accounts', 'parental_controls'], config.parentalControls);
  document.set('guests', config.guests);
  if (!isMap(document.get('progression', true))) document.set('progression', document.createNode({}));
  document.setIn(['progression', 'enabled'], config.progression);
  document.setIn(['progression', 'lock_items'], config.lockItems);
  document.set('custom_names', config.customNames);
  return document.toString({ lineWidth: 0, flowCollectionPadding: false });
}

/** The same for the part about monitoring. */
export function changeMetrics(text: string, { enabled, token }: MetricsSettings): string {
  const document = parse(text);
  read(document);
  if (!isMap(document.get('metrics', true))) document.set('metrics', document.createNode({}));
  document.setIn(['metrics', 'enabled'], enabled);
  if (token) document.setIn(['metrics', 'token'], token);
  else document.deleteIn(['metrics', 'token']);
  return document.toString({ lineWidth: 0, flowCollectionPadding: false });
}

/** The file with the settings. It may be missing. */
export class ConfigFile {
  constructor(readonly path: string) {}

  /** For the first start: begins with a copy of the example. */
  makeFrom(example: string): void {
    if (existsSync(this.path)) return;
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(this.path, readFileSync(example, 'utf8'), { mode: 0o600, flag: 'wx' });
  }

  read(): ServerSettings {
    try {
      return readSettings(this.text());
    } catch (error) {
      if (error instanceof ConfigError) throw new ConfigError(`${this.path}: ${error.message}`);
      throw error;
    }
  }

  /** Either the whole file is replaced, or nothing changes and this throws. */
  save(config: PublicConfig): void {
    this.replace(changeSettings(this.text(), config));
  }

  saveMetrics(metrics: MetricsSettings): void {
    this.replace(changeMetrics(this.text(), metrics));
  }

  private replace(text: string): void {
    const draft = `${this.path}.tmp`;
    try {
      // Contains the password of the administrator.
      writeFileSync(draft, text, { mode: 0o600 });
      chmodSync(draft, 0o600);
      renameSync(draft, this.path);
    } catch (error) {
      rmSync(draft, { force: true });
      throw error;
    }
  }

  private text(): string {
    try {
      return readFileSync(this.path, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return '';
      throw error;
    }
  }
}
