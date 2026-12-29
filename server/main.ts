import { dirname, join, resolve } from 'node:path';
import { Accounts } from './accounts/Accounts';
import { Backups } from './accounts/backups';
import { PgStore } from './accounts/PgStore';
import { SqliteStore } from './accounts/SqliteStore';
import { restore, type SqliteFile } from './accounts/sqliteFile';
import { startAdmin } from './admin/createAdmin';
import { ConfigFile } from './config';
import { Metrics } from './metrics';
import { itemsLocked } from '../src/progress/unlocks';
import { createFront } from './front';
import { createGameServer } from './createServer';
import { redirect, Tls } from './tls';

const { env } = process;
/** The built website, if no web server in front has it. */
const webDir = env.WEB_DIR || undefined;
const latency = Number(env.SIMULATED_LATENCY ?? 0);
if (!env.DATABASE_URL && !env.DATABASE_FILE) {
  throw new Error('Set DATABASE_FILE, for a file with the accounts, or DATABASE_URL, for PostgreSQL');
}

const configFile = env.CONFIG_FILE ?? 'config/server.yaml';
/** The file with the accounts, unless PostgreSQL has them. */
const place: SqliteFile | null = env.DATABASE_URL || !env.DATABASE_FILE ? null : {
  file: env.DATABASE_FILE,
  password: env.DATABASE_PASSWORD || undefined,
  before: env.DATABASE_PASSWORD_BEFORE || undefined,
  passwordFile: env.DATABASE_PASSWORD_FILE || join(dirname(configFile), 'database.password'),
};

const [command = 'start', path] = process.argv.slice(2);
const file = new ConfigFile(configFile);
if (command === 'start' && env.CONFIG_EXAMPLE) file.makeFrom(env.CONFIG_EXAMPLE);
// Before any date is used. A backup and bringing one back also work with a broken file.
if (command !== 'start') {
  try {
    useTimeZone(file.read().server.timeZone);
  } catch (error) {
    console.warn((error as Error).message);
  }
}
if (command === 'start') await serve();
else {
  await run().catch((error: Error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

/** For whoever runs the server: "backup", or "restore <file>". */
async function run(): Promise<void> {
  if (command !== 'backup' && (command !== 'restore' || !path)) throw new Error('Usage: backup, or restore <file>');
  if (!place) throw new Error('This installation uses PostgreSQL. Use pg_dump and pg_restore');
  if (command === 'backup') {
    if (!env.BACKUP_FOLDER) throw new Error('BACKUP_FOLDER is missing');
    console.log(`Saved ${await new Backups(place, env.BACKUP_FOLDER).once()}. It has the same password as the database`);
  } else {
    const kept = await restore(place, resolve(path!));
    console.log(`The accounts are restored.${kept ? ` Those from before are in ${kept}` : ''}`);
  }
}

/** TZ, if it is set, counts more than the settings. */
function useTimeZone(timeZone: string | undefined): void {
  if (timeZone && !env.TZ) env.TZ = timeZone;
}

async function serve(): Promise<void> {
  const { config, server: network, admin: adminConfig, https, metrics: metricsSettings } = file.read();
  useTimeZone(network.timeZone);
  // What is set in the environment counts, then the settings, then what the installation has.
  const port = Number(env.PORT ?? network.port ?? env.DEFAULT_PORT ?? 2567);
  // Empty means all addresses of this computer.
  const host = (env.HOST ?? network.host ?? env.DEFAULT_HOST) || undefined;
  if (https && !webDir) console.log('https in the settings is ignored: it is up to the web server in front, which has the website');
  // Whatever is wrong with the certificate stops the start.
  const tls = https && webDir ? await Tls.open(https, dirname(file.path)) : null;

  if (env.DATABASE_URL && env.NODE_ENV === 'production' && env.DATABASE_PASSWORD_CHOSEN === '') {
    console.warn('The database has the password that everybody knows. The documentation explains how to change it.');
  }
  const beforeUpgrade =
    place && env.BACKUP_FOLDER
      ? async (version: number) => console.log(`Saved the accounts before changing their tables: ${await new Backups(place, env.BACKUP_FOLDER!).beforeUpgrade(version)}`)
      : undefined;
  const store = place ? await SqliteStore.open(place, { beforeUpgrade }) : new PgStore(env.DATABASE_URL!);
  const accounts = new Accounts(store, config);
  // The server also starts without PostgreSQL. Accounts work as soon as it is there.
  if (store instanceof PgStore) await store.prepare().catch(() => console.error('The database does not answer yet'));
  const stopBackups = place && store instanceof SqliteStore && env.BACKUP_FOLDER ? new Backups(place, env.BACKUP_FOLDER).start(() => store.hasAccounts()) : null;
  const tidyUp = (): void => void accounts.tidyUp().catch(() => {});
  tidyUp();
  setInterval(tidyUp, 60 * 60 * 1000).unref();

  // Both count: an installation may name its own web server, and the settings yours.
  const gateways = [...(env.GATEWAYS?.split(',') ?? []), ...(network.gateways ?? [])].map((name) => name.trim()).filter(Boolean);
  const front = webDir ? await createFront({ webDir, gateways, make: tls?.make, encrypted: tls !== null }) : undefined;
  const metrics = new Metrics(metricsSettings, store);
  const server = createGameServer({ latency, accounts, front, metrics });
  const redirecting = tls && https?.redirectPort ? await redirect(https.redirectPort, port, host) : null;
  const admin = adminConfig && startAdmin({ ...adminConfig, https: adminConfig.https || tls !== null }, {
    store,
    accounts,
    saveConfig: (changed) => file.save(changed),
    metrics,
    saveMetrics: (changed) => file.saveMetrics(changed),
    port: Number(env.ADMIN_PORT ?? adminConfig.port ?? env.DEFAULT_ADMIN_PORT ?? 2568),
    host: env.ADMIN_HOST || adminConfig.host || env.DEFAULT_ADMIN_HOST || '127.0.0.1',
    makeServer: tls?.make,
  });
  server.onShutdown(async () => {
    redirecting?.close();
    tls?.close();
    stopBackups?.();
    await admin?.stop();
    await store.close();
  });
  await server.listen(port, host);
  // Players, addresses and codes are never logged.
  console.log(
    `Game server is ready on ${host ?? 'all addresses'}, port ${port}, ${tls ? 'https' : 'http'}${latency ? `, with ${latency} ms delay` : ''}. ` +
      `Accounts: ${config.accounts.join(' and ')}, sign-up: ${config.signup}, guests: ${config.guests}, ` +
      `metrics: ${metricsSettings.enabled ? (metricsSettings.token ? 'on, with a token' : 'on, readable by everybody') : 'off'}, ` +
      `parental controls: ${config.parentalControls ? 'on' : 'off'}, ` +
      `typed names: ${config.customNames ? 'on' : 'off'}, ` +
      `progression: ${config.progression ? 'on' : 'off'}, locked items: ${itemsLocked(config) ? 'on' : 'off'}, admin panel: ${adminConfig ? 'on' : 'off'}`,
  );
}
