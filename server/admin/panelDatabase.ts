import { GameDatabase } from '@colyseus/database';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { BetterSQLiteSession } from 'drizzle-orm/better-sqlite3/session';
import { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core/db';
import { SQLiteSyncDialect } from 'drizzle-orm/sqlite-core/dialect';
import type { PgStore } from '../accounts/PgStore';
import { SqliteStore } from '../accounts/SqliteStore';
import { accountsTable, profilesTable, sqliteAccountsTable, sqliteProfilesTable } from './tables';

/** The panel needs tables of its own, so it only works with a real database. */
export type PanelStore = PgStore | SqliteStore;

type Database = GameDatabase<Record<never, never>, 'pg'>;

export interface PanelDatabase {
  /** Its methods are the same for both databases; only the types of the tables differ. */
  database: Database;
  accountsTable: typeof accountsTable;
  profilesTable: typeof profilesTable;
  /** Takes the role away from everybody else. */
  keepOnlyAdmin(userId: string): Promise<void>;
}

/**
 * What drizzle's own function for better-sqlite3 does. That one insists on the package of this
 * name, which cannot encrypt; `libsql` has the same interface.
 */
function drizzleSqlite(client: SqliteStore['database']) {
  const dialect = new SQLiteSyncDialect();
  const session = new BetterSQLiteSession(client as never, dialect, {}, undefined);
  return Object.assign(new BaseSQLiteDatabase('sync', dialect, session as never, {}, undefined), { $client: client });
}

const ONLY_ADMIN = `UPDATE colyseus_roles SET role = 'user' WHERE user_id <> `;

/** Uses the connection of the store, and adds the panel's tables if they are missing. */
export async function openPanelDatabase(store: PanelStore): Promise<PanelDatabase> {
  if (store instanceof SqliteStore) {
    const database = new GameDatabase({ dialect: 'sqlite', db: drizzleSqlite(store.database) });
    await database.boot();
    return {
      database: database as unknown as Database,
      accountsTable: sqliteAccountsTable as unknown as typeof accountsTable,
      profilesTable: sqliteProfilesTable as unknown as typeof profilesTable,
      keepOnlyAdmin: async (userId) => void store.database.prepare(`${ONLY_ADMIN}?`).run(userId),
    };
  }
  await store.prepare();
  const database: Database = new GameDatabase({ dialect: 'pg', db: drizzlePg({ client: store.pool }) });
  await database.boot();
  return {
    database,
    accountsTable,
    profilesTable,
    keepOnlyAdmin: async (userId) => void (await store.pool.query(`${ONLY_ADMIN}$1`, [userId])),
  };
}
