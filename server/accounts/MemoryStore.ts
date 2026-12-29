import type { AccountRow, Counts, ListedAccount, ProfileRow, SessionRow, Store } from './Store';

/** Forgets everything when the program ends. For tests. */
export class MemoryStore implements Store {
  private readonly accounts = new Map<string, AccountRow>();
  private readonly people = new Map<string, ProfileRow>();
  private readonly sessions = new Map<string, SessionRow>();

  async addAccount(account: AccountRow, profile: ProfileRow): Promise<boolean> {
    if (await this.accountOf(account.user)) return false;
    this.accounts.set(account.id, structuredClone(account));
    this.people.set(profile.id, structuredClone(profile));
    return true;
  }

  async account(id: string): Promise<AccountRow | null> {
    return structuredClone(this.accounts.get(id) ?? null);
  }

  async accountOf(user: string): Promise<AccountRow | null> {
    return structuredClone([...this.accounts.values()].find((row) => row.user === user) ?? null);
  }

  async list(search: string, offset: number, limit: number): Promise<{ rows: ListedAccount[]; total: number }> {
    const found = [...this.accounts.values()].filter(({ user }) => user.includes(search));
    found.sort((a, b) => (a.user < b.user ? -1 : 1));
    const players = (id: string): number => [...this.people.values()].filter(({ accountId }) => accountId === id).length;
    const rows = found.slice(offset, offset + limit).map(({ id, user, kind }) => ({ id, user, kind, players: players(id) }));
    return { rows, total: found.length };
  }

  async counts(): Promise<Counts> {
    const of = (kind: string): number => [...this.accounts.values()].filter((row) => row.kind === kind).length;
    return { accounts: { family: of('family'), regular: of('regular') }, profiles: this.people.size };
  }

  async changeAccount(id: string, change: (row: AccountRow) => AccountRow): Promise<AccountRow | null> {
    const row = this.accounts.get(id);
    if (!row) return null;
    this.accounts.set(id, structuredClone(change(structuredClone(row))));
    return this.account(id);
  }

  async deleteAccount(id: string): Promise<void> {
    this.accounts.delete(id);
    for (const row of await this.profiles(id)) this.people.delete(row.id);
    await this.deleteSessionsOf(id);
  }

  async profiles(accountId: string): Promise<ProfileRow[]> {
    return structuredClone([...this.people.values()].filter((row) => row.accountId === accountId));
  }

  async profile(id: string): Promise<ProfileRow | null> {
    return structuredClone(this.people.get(id) ?? null);
  }

  async addProfile(profile: ProfileRow, max: number): Promise<boolean> {
    const count = [...this.people.values()].filter((row) => row.accountId === profile.accountId).length;
    if (count >= max || !this.accounts.has(profile.accountId)) return false;
    this.people.set(profile.id, structuredClone(profile));
    return true;
  }

  async changeProfile(id: string, change: (row: ProfileRow) => ProfileRow): Promise<ProfileRow | null> {
    const row = this.people.get(id);
    if (!row) return null;
    this.people.set(id, structuredClone(change(structuredClone(row))));
    return this.profile(id);
  }

  async deleteProfile(id: string): Promise<void> {
    this.people.delete(id);
  }

  async addSession(session: SessionRow): Promise<void> {
    this.sessions.set(session.tokenHash, { ...session });
  }

  async session(tokenHash: string): Promise<SessionRow | null> {
    return structuredClone(this.sessions.get(tokenHash) ?? null);
  }

  async deleteSession(tokenHash: string): Promise<void> {
    this.sessions.delete(tokenHash);
  }

  async deleteSessionsOf(accountId: string): Promise<void> {
    for (const row of [...this.sessions.values()]) if (row.accountId === accountId) this.sessions.delete(row.tokenHash);
  }

  async deleteSessionsBefore(time: number): Promise<void> {
    for (const row of [...this.sessions.values()]) if (row.expires < time) this.sessions.delete(row.tokenHash);
  }

  async ping(): Promise<void> {}

  async close(): Promise<void> {}
}
