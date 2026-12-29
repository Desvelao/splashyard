import { bigint, integer, jsonb, pgTable, text, uuid, doublePrecision } from 'drizzle-orm/pg-core';
import * as lite from 'drizzle-orm/sqlite-core';

/**
 * What the panel knows about our tables. It shows every column that is listed
 * here, so passwords, PINs, recovery codes and sessions are left out on purpose.
 * The real tables are made by `accounts/migrations.ts`.
 */
export const accountsTable = pgTable('accounts', {
  id: uuid('id').primaryKey(),
  user_name: text('user_name').notNull(),
  kind: text('kind').notNull(),
  password_tries: integer('password_tries').notNull(),
  pin_tries: integer('pin_tries').notNull(),
});

export const profilesTable = pgTable('profiles', {
  id: uuid('id').primaryKey(),
  account_id: uuid('account_id').notNull(),
  position: bigint('position', { mode: 'number' }).notNull(),
  name: jsonb('name').notNull(),
  look: jsonb('look').notNull(),
  progress: jsonb('progress').notNull(),
  together: text('together').notNull(),
  daily_minutes: integer('daily_minutes'),
  played_day: text('played_day').notNull(),
  played_seconds: doublePrecision('played_seconds').notNull(),
});

/** The same tables in the file of SQLite. */
export const sqliteAccountsTable = lite.sqliteTable('accounts', {
  id: lite.text('id').primaryKey(),
  user_name: lite.text('user_name').notNull(),
  kind: lite.text('kind').notNull(),
  password_tries: lite.integer('password_tries').notNull(),
  pin_tries: lite.integer('pin_tries').notNull(),
});

export const sqliteProfilesTable = lite.sqliteTable('profiles', {
  id: lite.text('id').primaryKey(),
  account_id: lite.text('account_id').notNull(),
  position: lite.integer('position').notNull(),
  name: lite.text('name', { mode: 'json' }).notNull(),
  look: lite.text('look', { mode: 'json' }).notNull(),
  progress: lite.text('progress', { mode: 'json' }).notNull(),
  together: lite.text('together').notNull(),
  daily_minutes: lite.integer('daily_minutes'),
  played_day: lite.text('played_day').notNull(),
  played_seconds: lite.real('played_seconds').notNull(),
});
