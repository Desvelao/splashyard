/**
 * Changes to the PostgreSQL database, in order. They run once each when the server starts.
 * Never change one that has been released; add another one instead.
 */
export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE accounts (
    id uuid PRIMARY KEY,
    user_name text NOT NULL UNIQUE,
    password_hash text NOT NULL,
    recovery_hash text NOT NULL,
    pin_hash text,
    password_tries integer NOT NULL DEFAULT 0,
    password_blocked_until bigint NOT NULL DEFAULT 0,
    pin_tries integer NOT NULL DEFAULT 0,
    pin_blocked_until bigint NOT NULL DEFAULT 0,
    kind text NOT NULL DEFAULT 'family'
  );
  CREATE TABLE profiles (
    id uuid PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
    position bigint GENERATED ALWAYS AS IDENTITY,
    name jsonb NOT NULL,
    look jsonb NOT NULL,
    progress jsonb NOT NULL,
    together text NOT NULL,
    daily_minutes integer,
    played_day text NOT NULL,
    played_seconds double precision NOT NULL
  );
  CREATE INDEX profiles_account ON profiles (account_id);
  CREATE TABLE sessions (
    token_hash text PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
    expires bigint NOT NULL
  );
  CREATE INDEX sessions_account ON sessions (account_id);
  `,
];

/** The same for the file of SQLite. A change of the tables needs an entry in both. */
export const SQLITE_MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE accounts (
    id text PRIMARY KEY,
    user_name text NOT NULL UNIQUE,
    password_hash text NOT NULL,
    recovery_hash text NOT NULL,
    pin_hash text,
    password_tries integer NOT NULL DEFAULT 0,
    password_blocked_until integer NOT NULL DEFAULT 0,
    pin_tries integer NOT NULL DEFAULT 0,
    pin_blocked_until integer NOT NULL DEFAULT 0,
    kind text NOT NULL DEFAULT 'family'
  ) STRICT;
  CREATE TABLE profiles (
    position integer PRIMARY KEY AUTOINCREMENT,
    id text NOT NULL UNIQUE,
    account_id text NOT NULL REFERENCES accounts ON DELETE CASCADE,
    name text NOT NULL,
    look text NOT NULL,
    progress text NOT NULL,
    together text NOT NULL,
    daily_minutes integer,
    played_day text NOT NULL,
    played_seconds real NOT NULL
  ) STRICT;
  CREATE INDEX profiles_account ON profiles (account_id);
  CREATE TABLE sessions (
    token_hash text PRIMARY KEY,
    account_id text NOT NULL REFERENCES accounts ON DELETE CASCADE,
    expires integer NOT NULL
  ) STRICT;
  CREATE INDEX sessions_account ON sessions (account_id);
  `,
];
