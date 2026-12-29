import { DEFAULT_WEAPON_RULES } from '../../src/weapons/weaponRules';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NO_METRICS } from '../../server/metrics';
import { changeMetrics, changeSettings, ConfigFile, readSettings } from '../../server/config';
import type { PublicConfig } from '../../src/net/accounts';

const NORMAL: PublicConfig = { accounts: ['family', 'regular'], signup: 'open', guests: 'all', parentalControls: true, progression: true, lockItems: false, customNames: false, weapons: DEFAULT_WEAPON_RULES };
const STRICT: PublicConfig = { accounts: ['regular'], signup: 'closed', guests: 'none', parentalControls: false, progression: false, lockItems: true, customNames: true, weapons: DEFAULT_WEAPON_RULES };
const PASSWORD = 'a very long password';
const ADMIN = `admin:\n  email: " Boss@Toys.example "\n  password: ${PASSWORD} # secret\n`;
const HTTPS = 'https:\n  enabled: true\n  certificate: tls/cert.pem # mine\n  key: /etc/key.pem\n  redirect_port: 80\n';

describe('settings of the server', () => {
  it('have defaults', () => {
    for (const text of ['', '# nothing\n', 'accounts:\n', 'accounts: {}\nadmin:\n']) {
      expect(readSettings(text)).toEqual({ config: NORMAL, server: {}, admin: null, https: null, metrics: NO_METRICS });
    }
    expect(readSettings(readFileSync('config/server.example.yaml', 'utf8'))).toEqual({ config: NORMAL, server: {}, admin: null, https: null, metrics: NO_METRICS });
  });

  it('can be changed', () => {
    const text = 'accounts:\n  types: [regular]\n  signup: closed\n  parental_controls: false\nguests: none\nprogression:\n  enabled: false\n  lock_items: true\ncustom_names: true\n';
    expect(readSettings(text + ADMIN)).toEqual({
      config: STRICT,
      server: {},
      admin: { email: 'boss@toys.example', password: PASSWORD, https: false },
      https: null,
      metrics: NO_METRICS,
    });
  });

  it('can say where the game is, and keeps that when the panel saves', () => {
    const text = `server:\n  host: 0.0.0.0\n  port: 443\n  time_zone: Europe/Madrid\n  gateways: [caddy, 10.0.0.1]\n${ADMIN}  host: 127.0.0.1\n  port: 9000\n`;
    const read = readSettings(text);
    expect(read.server).toEqual({ host: '0.0.0.0', port: 443, timeZone: 'Europe/Madrid', gateways: ['caddy', '10.0.0.1'] });
    expect(read.admin).toMatchObject({ host: '127.0.0.1', port: 9000 });
    const saved = readSettings(changeSettings(text, STRICT));
    expect(saved).toEqual({ ...read, config: STRICT });
  });

  it('can switch metrics on, with a token that the panel writes and removes', () => {
    const token = 'a-secret-token-123456';
    expect(readSettings(`metrics:\n  enabled: true\n  token: ${token}\n`).metrics).toEqual({ enabled: true, token });
    const saved = changeMetrics('guests: none # mine\n', { enabled: true, token });
    expect(saved).toContain('# mine');
    expect(readSettings(saved).metrics).toEqual({ enabled: true, token });
    const without = changeMetrics(saved, { enabled: false, token: null });
    expect(without).not.toContain(token);
    expect(readSettings(without).metrics).toEqual(NO_METRICS);
  });

  it('can name a certificate', () => {
    const { https } = readSettings(HTTPS);
    expect(https).toEqual({ certificate: 'tls/cert.pem', key: '/etc/key.pem', redirectPort: 80 });
    expect(readSettings('https:\n  enabled: false\n  certificate: a.pem\n').https).toBeNull();
    // As it is in the example, without the signs in front.
    const example = readFileSync('config/server.example.yaml', 'utf8');
    const lines = example.slice(example.indexOf('#https:')).replace(/^#/gm, '');
    expect(readSettings(lines).https).toEqual({ certificate: 'tls/cert.pem', key: 'tls/key.pem', redirectPort: 80 });
  });

  it.each([
    ['accounts: { types: [] }', 'at least one of: family, regular'],
    ['accounts: { types: family }', 'must be a list'],
    ['accounts: { types: [child] }', 'at least one of'],
    ['accounts: { parental_controls: yes }', 'true or false'],
    ['accounts: { sign-up: open }', 'unknown setting "sign-up"'],
    ['accounts: closed', 'must contain settings'],
    ['weapons: { ownChoice: true }', 'unknown setting "ownChoice"'],
    ['weapons: { own_choice: 1 }', 'true or false'],
    ['weapons: { presets: [] }', '1 to 12'],
    ['weapons: { presets: [{ weapons: all }] }', 'needs a name'],
    ['weapons: { presets: [{ name: A, weapon: all }] }', 'unknown setting "weapon"'],
    ['weapons: { presets: [{ name: A, weapons: [cannon] }] }', 'at least one of: water-gun'],
    ['weapons: { presets: [{ name: A, weapons: all }, { name: a, weapons: all }] }', 'Two presets'],
    ['progression: { enabled: off please }', 'true or false'],
    ['progression: { lock_items: 1 }', 'true or false'],
    ['progression: { locked: true }', 'unknown setting "locked"'],
    ['custom_names: maybe', 'true or false'],
    ['metrics: { enabled: 1 }', 'true or false'],
    ['metrics: { token: short }', '16 to 200'],
    ['metrics: { password: x }', 'unknown setting "password"'],
    ['guests: everybody', 'one of: all, alone, none'],
    ['guest: none', 'unknown setting "guest"'],
    ['- guests', 'must contain settings'],
    ['guests: all\nguests: none', 'Line 2'],
    ['admin: { password: a very long password }', 'e-mail'],
    ['admin: { email: a@b, password: short }', 'at least 12'],
    ['admin: { email: a@b, password: 123456789012 }', 'quotes'],
    ['https: { enabled: true }', 'needs a certificate'],
    ['https: { enabled: true, certificate: a.pem }', 'and a key'],
    ['https: { certificate: a.pem, key: b.pem }', 'https.enabled is missing'],
    ['https: { enabled: on, certificate: a.pem, key: b.pem }', 'true or false'],
    ['https: { enabled: false, redirect_port: 0 }', 'must be a port'],
    ['https: { enabled: false, cert: a.pem }', 'unknown setting "cert"'],
    ['server: { port: 0 }', 'server.port must be a port'],
    ['server: { port: "80" }', 'must be a port'],
    ['server: { host: "a b" }', 'address or a name'],
    ['server: { time_zone: Europe/Nowhere }', 'time zone'],
    ['server: { gateways: caddy }', 'must be a list'],
    ['server: { gateways: ["a b"] }', 'address or a name'],
    ['server: { timeZone: UTC }', 'unknown setting "timeZone"'],
    ['admin: { email: a@b, password: a very long password, port: 70000 }', 'admin.port must be a port'],
  ])('stop the server when they are wrong: %s', (text, problem) => {
    expect(() => readSettings(text)).toThrow(problem);
  });

  it('never repeat the password in a message', () => {
    let message = '';
    try {
      readSettings(`admin:\n  password: "${PASSWORD}\n`);
    } catch (error) {
      message = String(error);
    }
    expect(message).toContain('not valid YAML');
    expect(message).not.toContain(PASSWORD);
  });
});

describe('the file with the settings', () => {
  let folder: string;
  let file: ConfigFile;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'settings-'));
    file = new ConfigFile(join(folder, 'server.yaml'));
  });
  afterEach(() => {
    chmodSync(folder, 0o700);
    rmSync(folder, { recursive: true });
  });

  it('may be missing, and is made when something is saved', () => {
    expect(file.read()).toEqual({ config: NORMAL, server: {}, admin: null, https: null, metrics: NO_METRICS });
    file.save(STRICT);
    expect(file.read()).toEqual({ config: STRICT, server: {}, admin: null, https: null, metrics: NO_METRICS });
  });

  it('keeps comments and the administrator, and is private', () => {
    const example = readFileSync('config/server.example.yaml', 'utf8');
    writeFileSync(file.path, `${example}${ADMIN}`);
    file.save(STRICT);
    const text = readFileSync(file.path, 'utf8');
    for (const line of example.split('\n').filter((one) => one.trim().startsWith('#'))) expect(text).toContain(line);
    expect(text).toContain(`password: ${PASSWORD} # secret`);
    expect(text).toContain('types: [regular]');
    expect(file.read()).toMatchObject({ config: STRICT, admin: { password: PASSWORD } });
    expect(statSync(file.path).mode & 0o777).toBe(0o600);
    expect(readdirSync(folder)).toEqual(['server.yaml']);
    file.save(NORMAL);
    expect(file.read().config).toEqual(NORMAL);
  });

  it('changes presets of weapons, and keeps the comments of the others', () => {
    writeFileSync(file.path, 'weapons:\n  # mine\n  presets:\n    - name: A # first\n      weapons: [slingshot]\n    - name: B # second\n      weapons: all\n');
    const { config } = file.read();
    expect(config.weapons).toMatchObject({ ownChoice: true, presets: [{ name: 'A' }, { name: 'B' }] });
    const [a, b] = config.weapons.presets;
    const weapons = { ownChoice: false, presets: [b!, { name: 'C: "new"', weapons: ['water-gun'] }] };
    file.save({ ...config, weapons });
    const text = readFileSync(file.path, 'utf8');
    expect(text).toContain('name: B # second');
    expect(text).toContain('# mine');
    expect(text).not.toContain('first');
    expect(file.read().config.weapons).toEqual(weapons);
    file.save({ ...config, weapons: { ownChoice: true, presets: [a!] } });
    expect(readFileSync(file.path, 'utf8')).toContain('weapons: [slingshot]');
  });

  it('gets presets of weapons if it had none', () => {
    const weapons = { ownChoice: true, presets: [{ name: 'Only one', weapons: ['slingshot'] }] };
    file.save({ ...NORMAL, weapons });
    expect(file.read().config.weapons).toEqual(weapons);
  });

  it('keeps HTTPS as it is when something is saved', () => {
    writeFileSync(file.path, HTTPS);
    file.save(STRICT);
    expect(readFileSync(file.path, 'utf8')).toContain('certificate: tls/cert.pem # mine');
    expect(file.read()).toMatchObject({ config: STRICT, https: { key: '/etc/key.pem', redirectPort: 80 } });
  });

  it('can begin as a copy of the example, but is never replaced by it', () => {
    file.makeFrom('config/server.example.yaml');
    expect(file.read()).toEqual({ config: NORMAL, server: {}, admin: null, https: null, metrics: NO_METRICS });
    expect(statSync(file.path).mode & 0o777).toBe(0o600);
    writeFileSync(file.path, 'guests: alone\n');
    file.makeFrom('config/server.example.yaml');
    expect(readFileSync(file.path, 'utf8')).toBe('guests: alone\n');
    const other = new ConfigFile(join(folder, 'new', 'server.yaml'));
    other.makeFrom('config/server.example.yaml');
    expect(existsSync(other.path)).toBe(true);
  });

  it('stays the same if it is broken or cannot be written', () => {
    writeFileSync(file.path, 'guests: everybody\n');
    expect(() => file.save(STRICT)).toThrow('one of');
    expect(readFileSync(file.path, 'utf8')).toBe('guests: everybody\n');
    writeFileSync(file.path, 'guests: alone\n');
    chmodSync(folder, 0o500);
    expect(() => file.save(STRICT)).toThrow('EACCES');
    expect(file.read().config.guests).toBe('alone');
  });
});
