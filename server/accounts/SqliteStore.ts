import type Database from 'libsql';
import type { AccountRow, Counts, ListedAccount, ProfileRow, SessionRow, Store } from './Store';
import { SQLITE_MIGRATIONS } from './migrations';
import { toAccount, toKind, toProfile, type Row } from './rows';
import { connect, prepareFile, type SqliteFile } from './sqliteFile';

const JSON_COLUMNS = ['name', 'look', 'progress'];

/** JSON is text here. Something broken counts as missing, like everywhere else. */
function readProfile(row: Row): ProfileRow {
  const copy = { ...row };
  for (const column of JSON_COLUMNS) {
    try {
      copy[column] = JSON.parse(String(row[column]));
    } catch {
      copy[column] = null;
    }
  }
  return toProfile(copy);
}

type Value = string | number | null;

export interface OpenOptions {
  /** Called before the tables of an existing file are changed. If it throws, they stay as they are. */
  beforeUpgrade?: (version: number) => Promise<unknown>;
  /** For tests. */
  migrations?: readonly string[];
}

/** Keeps accounts in one encrypted file. Needs no other program. */
export class SqliteStore implements Store {
  /** By their text, of which there are few. The library cannot free them, so new ones each time would pile up. */
  private readonly prepared = new Map<string, Database.Statement>();

  private constructor(
    /** Also used by the administration panel, for its own tables. */
    readonly database: Database.Database,
    migrations: readonly string[],
  ) {
    database.exec('PRAGMA busy_timeout = 10000');
    database.exec('PRAGMA journal_mode = WAL');
    database.exec('PRAGMA synchronous = FULL');
    database.exec('PRAGMA foreign_keys = ON');
    this.migrate(migrations);
  }

  /** Opens the file, or makes it. Throws if that is impossible, also if the password is wrong. */
  static async open(place: SqliteFile, { beforeUpgrade, migrations = SQLITE_MIGRATIONS }: OpenOptions = {}): Promise<SqliteStore> {
    const database = connect(place.file, await prepareFile(place));
    try {
      const { user_version: done } = database.prepare('PRAGMA user_version').get() as Row;
      // Not for a new file, which has nothing to lose.
      if (Number(done) > 0 && Number(done) < migrations.length) await beforeUpgrade?.(Number(done));
      return new SqliteStore(database, migrations);
    } catch (error) {
      database.close();
      throw error;
    }
  }

  /** Whether there is anything worth saving. */
  hasAccounts(): boolean {
    return this.get('SELECT 1 FROM accounts LIMIT 1') !== undefined;
  }

  async addAccount(account: AccountRow, profile: ProfileRow): Promise<boolean> {
    return this.transaction(() => {
      if (this.get('SELECT 1 FROM accounts WHERE user_name = ?', account.user)) return false;
      this.run(
        'INSERT INTO accounts (id, kind, user_name, password_hash, recovery_hash, pin_hash) VALUES (?, ?, ?, ?, ?, ?)',
        account.id, account.kind, account.user, account.passwordHash, account.recoveryHash, account.pinHash,
      );
      this.insertProfile(profile);
      return true;
    });
  }

  async account(id: string): Promise<AccountRow | null> {
    return this.one('SELECT * FROM accounts WHERE id = ?', toAccount, id);
  }

  async accountOf(user: string): Promise<AccountRow | null> {
    return this.one('SELECT * FROM accounts WHERE user_name = ?', toAccount, user);
  }

  async list(search: string, offset: number, limit: number): Promise<{ rows: ListedAccount[]; total: number }> {
    const found = 'FROM accounts WHERE instr(user_name, ?) > 0';
    const rows = this.all(
      `SELECT id, user_name, kind, (SELECT count(*) FROM profiles WHERE account_id = accounts.id) AS players
       ${found} ORDER BY user_name LIMIT ? OFFSET ?`,
      search, limit, offset,
    );
    return {
      rows: rows.map((row) => ({ id: String(row.id), user: String(row.user_name), kind: toKind(row.kind), players: Number(row.players) })),
      total: Number(this.get(`SELECT count(*) AS total ${found}`, search)?.total ?? 0),
    };
  }

  async changeAccount(id: string, change: (row: AccountRow) => AccountRow): Promise<AccountRow | null> {
    return this.transaction(() => {
      const found = this.one('SELECT * FROM accounts WHERE id = ?', toAccount, id);
      if (!found) return null;
      const row = change(found);
      this.run(
        `UPDATE accounts SET password_hash = ?, recovery_hash = ?, pin_hash = ?, password_tries = ?,
         password_blocked_until = ?, pin_tries = ?, pin_blocked_until = ? WHERE id = ?`,
        row.passwordHash, row.recoveryHash, row.pinHash, row.passwordTries, row.passwordBlockedUntil, row.pinTries, row.pinBlockedUntil, id,
      );
      return row;
    });
  }

  async deleteAccount(id: string): Promise<void> {
    this.run('DELETE FROM accounts WHERE id = ?', id);
  }

  async profiles(accountId: string): Promise<ProfileRow[]> {
    return this.all('SELECT * FROM profiles WHERE account_id = ? ORDER BY position', accountId).map(readProfile);
  }

  async profile(id: string): Promise<ProfileRow | null> {
    return this.one('SELECT * FROM profiles WHERE id = ?', readProfile, id);
  }

  async addProfile(profile: ProfileRow, max: number): Promise<boolean> {
    return this.transaction(() => {
      const count = Number(this.get('SELECT count(*) AS count FROM profiles WHERE account_id = ?', profile.accountId)!.count);
      if (count >= max || !this.get('SELECT 1 FROM accounts WHERE id = ?', profile.accountId)) return false;
      this.insertProfile(profile);
      return true;
    });
  }

  async changeProfile(id: string, change: (row: ProfileRow) => ProfileRow): Promise<ProfileRow | null> {
    return this.transaction(() => {
      const found = this.one('SELECT * FROM profiles WHERE id = ?', readProfile, id);
      if (!found) return null;
      const row = change(found);
      this.run(
        `UPDATE profiles SET name = ?, look = ?, progress = ?, together = ?, daily_minutes = ?, played_day = ?,
         played_seconds = ? WHERE id = ?`,
        ...values(row), id,
      );
      return row;
    });
  }

  async deleteProfile(id: string): Promise<void> {
    this.run('DELETE FROM profiles WHERE id = ?', id);
  }

  async addSession({ tokenHash, accountId, expires }: SessionRow): Promise<void> {
    this.run('INSERT INTO sessions (token_hash, account_id, expires) VALUES (?, ?, ?)', tokenHash, accountId, expires);
  }

  async session(tokenHash: string): Promise<SessionRow | null> {
    return this.one(
      'SELECT * FROM sessions WHERE token_hash = ?',
      (row) => ({ tokenHash, accountId: String(row.account_id), expires: Number(row.expires) }),
      tokenHash,
    );
  }

  async deleteSession(tokenHash: string): Promise<void> {
    this.run('DELETE FROM sessions WHERE token_hash = ?', tokenHash);
  }

  async deleteSessionsOf(accountId: string): Promise<void> {
    this.run('DELETE FROM sessions WHERE account_id = ?', accountId);
  }

  async deleteSessionsBefore(time: number): Promise<void> {
    this.run('DELETE FROM sessions WHERE expires < ?', time);
  }

  async counts(): Promise<Counts> {
    const rows = this.all('SELECT kind, count(*) AS total FROM accounts GROUP BY kind');
    const of = (kind: string): number => Number(rows.find((row) => row.kind === kind)?.total ?? 0);
    const [profiles] = this.all('SELECT count(*) AS total FROM profiles');
    return { accounts: { family: of('family'), regular: of('regular') }, profiles: Number(profiles!.total) };
  }

  async ping(): Promise<void> {
    this.get('SELECT 1 FROM accounts LIMIT 1');
  }

  async close(): Promise<void> {
    if (!this.database.open) return;
    // The library only lets go of the file once the statements are cleared from memory, normally with
    // the end of the program. So what is in the second file goes into the first one here.
    this.database.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    this.prepared.clear();
    this.database.close();
  }

  private insertProfile(row: ProfileRow): void {
    this.run(
      `INSERT INTO profiles (id, account_id, name, look, progress, together, daily_minutes, played_day, played_seconds)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      row.id, row.accountId, ...values(row),
    );
  }

  private all(text: string, ...given: Value[]): Row[] {
    return this.statement(text).all(...given) as Row[];
  }

  private get(text: string, ...given: Value[]): Row | undefined {
    return this.statement(text).get(...given) as Row | undefined;
  }

  private one<T>(text: string, read: (row: Row) => T, ...given: Value[]): T | null {
    const row = this.get(text, ...given);
    return row ? read(row) : null;
  }

  private run(text: string, ...given: Value[]): void {
    this.statement(text).run(...given);
  }

  private statement(text: string): Database.Statement {
    const known = this.prepared.get(text) ?? this.database.prepare(text);
    this.prepared.set(text, known);
    return known;
  }

  /** `work` cannot wait for anything, so nothing else happens in between. */
  private transaction<T>(work: () => T): T {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.database.exec('COMMIT');
      return result;
    } catch (error) {
      if (this.database.inTransaction) this.database.exec('ROLLBACK');
      throw error;
    }
  }

  private migrate(migrations: readonly string[]): void {
    this.transaction(() => {
      const done = Number(this.get('PRAGMA user_version')!.user_version);
      if (done > migrations.length) throw new Error('The database belongs to a newer version of the game');
      for (const step of migrations.slice(done)) this.database.exec(step);
      this.database.exec(`PRAGMA user_version = ${migrations.length}`);
    });
  }
}

const values = (row: ProfileRow): Value[] => [
  JSON.stringify(row.name),
  JSON.stringify(row.look),
  JSON.stringify(row.progress),
  row.together,
  row.dailyMinutes,
  row.playedDay,
  row.playedSeconds,
];
