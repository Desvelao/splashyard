import pg from 'pg';
import { MIGRATIONS } from './migrations';
import { toAccount, toKind, toProfile, type Row } from './rows';
import type { AccountRow, Counts, ListedAccount, ProfileRow, SessionRow, Store } from './Store';

/** Any number that only this program uses, so that two servers do not migrate at the same time. */
const MIGRATION_LOCK = 7_240_616;
const UNIQUE_VIOLATION = '23505';

type Queryable = Pick<pg.ClientBase, 'query'>;

/** Keeps accounts in PostgreSQL. */
export class PgStore implements Store {
  /** Also used by the administration panel, for its own tables. */
  readonly pool: pg.Pool;
  private ready: Promise<void> | null = null;

  constructor(url: string) {
    this.pool = new pg.Pool({ connectionString: url, max: 10, connectionTimeoutMillis: 5000 });
    // Broken idle connections are replaced; without a listener they would end the program.
    this.pool.on('error', () => {});
  }

  /** Brings the tables up to date. Tried again with the next request if the database is not there yet. */
  prepare(): Promise<void> {
    this.ready ??= this.migrate().catch((error: unknown) => {
      this.ready = null;
      throw error;
    });
    return this.ready;
  }

  async addAccount(account: AccountRow, profile: ProfileRow): Promise<boolean> {
    try {
      await this.transaction(async (client) => {
        await client.query(
          `INSERT INTO accounts (id, kind, user_name, password_hash, recovery_hash, pin_hash) VALUES ($1, $2, $3, $4, $5, $6)`,
          [account.id, account.kind, account.user, account.passwordHash, account.recoveryHash, account.pinHash],
        );
        await insertProfile(client, profile);
      });
      return true;
    } catch (error) {
      if (error instanceof pg.DatabaseError && error.code === UNIQUE_VIOLATION) return false;
      throw error;
    }
  }

  async account(id: string): Promise<AccountRow | null> {
    return this.one('SELECT * FROM accounts WHERE id = $1', [id], toAccount);
  }

  async accountOf(user: string): Promise<AccountRow | null> {
    return this.one('SELECT * FROM accounts WHERE user_name = $1', [user], toAccount);
  }

  async list(search: string, offset: number, limit: number): Promise<{ rows: ListedAccount[]; total: number }> {
    const found = 'FROM accounts WHERE position($1 in user_name) > 0';
    const [count] = await this.query(`SELECT count(*) AS total ${found}`, [search]);
    const rows = await this.query(
      `SELECT id, user_name, kind, (SELECT count(*) FROM profiles WHERE account_id = accounts.id) AS players
       ${found} ORDER BY user_name COLLATE "C" LIMIT $2 OFFSET $3`,
      [search, limit, offset],
    );
    const toListed = (row: Row): ListedAccount => ({
      id: String(row.id),
      user: String(row.user_name),
      kind: toKind(row.kind),
      players: Number(row.players),
    });
    return { rows: rows.map(toListed), total: Number(count?.total ?? 0) };
  }

  async changeAccount(id: string, change: (row: AccountRow) => AccountRow): Promise<AccountRow | null> {
    return this.transaction(async (client) => {
      const { rows } = await client.query<Row>('SELECT * FROM accounts WHERE id = $1 FOR UPDATE', [id]);
      if (!rows[0]) return null;
      const row = change(toAccount(rows[0]));
      await client.query(
        `UPDATE accounts SET password_hash = $2, recovery_hash = $3, pin_hash = $4, password_tries = $5,
         password_blocked_until = $6, pin_tries = $7, pin_blocked_until = $8 WHERE id = $1`,
        [id, row.passwordHash, row.recoveryHash, row.pinHash, row.passwordTries, row.passwordBlockedUntil, row.pinTries, row.pinBlockedUntil],
      );
      return row;
    });
  }

  async deleteAccount(id: string): Promise<void> {
    await this.query('DELETE FROM accounts WHERE id = $1', [id]);
  }

  async profiles(accountId: string): Promise<ProfileRow[]> {
    return (await this.query('SELECT * FROM profiles WHERE account_id = $1 ORDER BY position', [accountId])).map(toProfile);
  }

  async profile(id: string): Promise<ProfileRow | null> {
    return this.one('SELECT * FROM profiles WHERE id = $1', [id], toProfile);
  }

  async addProfile(profile: ProfileRow, max: number): Promise<boolean> {
    return this.transaction(async (client) => {
      // Locks the account, so that two requests cannot both take the last place.
      const { rows } = await client.query('SELECT 1 FROM accounts WHERE id = $1 FOR UPDATE', [profile.accountId]);
      const count = await client.query('SELECT 1 FROM profiles WHERE account_id = $1', [profile.accountId]);
      if (rows.length === 0 || count.rows.length >= max) return false;
      await insertProfile(client, profile);
      return true;
    });
  }

  async changeProfile(id: string, change: (row: ProfileRow) => ProfileRow): Promise<ProfileRow | null> {
    return this.transaction(async (client) => {
      const { rows } = await client.query<Row>('SELECT * FROM profiles WHERE id = $1 FOR UPDATE', [id]);
      if (!rows[0]) return null;
      const row = change(toProfile(rows[0]));
      await client.query(
        `UPDATE profiles SET name = $2, look = $3, progress = $4, together = $5, daily_minutes = $6,
         played_day = $7, played_seconds = $8 WHERE id = $1`,
        [id, ...profileValues(row)],
      );
      return row;
    });
  }

  async deleteProfile(id: string): Promise<void> {
    await this.query('DELETE FROM profiles WHERE id = $1', [id]);
  }

  async addSession({ tokenHash, accountId, expires }: SessionRow): Promise<void> {
    await this.query('INSERT INTO sessions (token_hash, account_id, expires) VALUES ($1, $2, $3)', [tokenHash, accountId, expires]);
  }

  async session(tokenHash: string): Promise<SessionRow | null> {
    return this.one('SELECT * FROM sessions WHERE token_hash = $1', [tokenHash], (row) => ({
      tokenHash,
      accountId: String(row.account_id),
      expires: Number(row.expires),
    }));
  }

  async deleteSession(tokenHash: string): Promise<void> {
    await this.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
  }

  async deleteSessionsOf(accountId: string): Promise<void> {
    await this.query('DELETE FROM sessions WHERE account_id = $1', [accountId]);
  }

  async deleteSessionsBefore(time: number): Promise<void> {
    await this.query('DELETE FROM sessions WHERE expires < $1', [time]);
  }

  async counts(): Promise<Counts> {
    const rows = await this.query('SELECT kind, count(*) AS total FROM accounts GROUP BY kind', []);
    const of = (kind: string): number => Number(rows.find((row) => row.kind === kind)?.total ?? 0);
    const [profiles] = await this.query('SELECT count(*) AS total FROM profiles', []);
    return { accounts: { family: of('family'), regular: of('regular') }, profiles: Number(profiles!.total) };
  }

  async ping(): Promise<void> {
    await this.query('SELECT 1 FROM accounts LIMIT 1', []);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  private async query(text: string, values: unknown[]): Promise<Row[]> {
    await this.prepare();
    return (await this.pool.query<Row>(text, values)).rows;
  }

  private async one<T>(text: string, values: unknown[], read: (row: Row) => T): Promise<T | null> {
    const [row] = await this.query(text, values);
    return row ? read(row) : null;
  }

  private async transaction<T>(work: (client: Queryable) => Promise<T>): Promise<T> {
    await this.prepare();
    return this.connected(work);
  }

  private async connected<T>(work: (client: Queryable) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    let broken = false;
    // While it is checked out, the pool does not listen: a lost connection would end the program.
    const lost = (): void => void (broken = true);
    client.on('error', lost);
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => (broken = true));
      throw error;
    } finally {
      client.off('error', lost);
      client.release(broken);
    }
  }

  private migrate(): Promise<void> {
    return this.connected(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK]);
      await client.query('CREATE TABLE IF NOT EXISTS migrations (number integer PRIMARY KEY)');
      const { rows } = await client.query<{ done: number }>('SELECT count(*)::integer AS done FROM migrations');
      const done = rows[0]?.done ?? 0;
      if (done > MIGRATIONS.length) throw new Error('The database belongs to a newer version of the game');
      for (let number = done; number < MIGRATIONS.length; number++) {
        await client.query(MIGRATIONS[number]!);
        await client.query('INSERT INTO migrations (number) VALUES ($1)', [number + 1]);
      }
    });
  }
}

function profileValues(row: ProfileRow): unknown[] {
  return [
    JSON.stringify(row.name),
    JSON.stringify(row.look),
    JSON.stringify(row.progress),
    row.together,
    row.dailyMinutes,
    row.playedDay,
    row.playedSeconds,
  ];
}

async function insertProfile(client: Queryable, row: ProfileRow): Promise<void> {
  await client.query(
    `INSERT INTO profiles (id, account_id, name, look, progress, together, daily_minutes, played_day, played_seconds)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [row.id, row.accountId, ...profileValues(row)],
  );
}
