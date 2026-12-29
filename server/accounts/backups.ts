import { chownSync, copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { backUp, type SqliteFile } from './sqliteFile';

const DAYS = 7;
const WEEKS = 4;
const LOOK_MS = 60 * 60 * 1000;
const ENDING = '.sqlite';

const two = (value: number): string => String(value).padStart(2, '0');
export const dayOf = (date: Date): string => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

/** Year and week as in ISO 8601, where a week belongs to the year of its Thursday. */
export function weekOf(date: Date): string {
  const thursday = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 4 - (date.getDay() || 7), 12);
  const first = new Date(thursday.getFullYear(), 0, 1, 12);
  const days = Math.round((thursday.getTime() - first.getTime()) / 86_400_000);
  return `${thursday.getFullYear()}-${two(Math.floor(days / 7) + 1)}`;
}

/** Saves the file with the accounts while the game goes on, with the same password. The same rules as in deploy/backup.sh, which is for PostgreSQL. */
export class Backups {
  constructor(
    private readonly place: SqliteFile,
    private readonly folder: string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Before the tables are changed. Older versions can use it again. Never deleted. */
  async beforeUpgrade(version: number): Promise<string> {
    const name = `upgrade-from-${version}-${dayOf(this.now())}-${this.now().getTime()}${ENDING}`;
    await this.write(name);
    return join(this.folder, name);
  }

  /** One backup right now. These are never deleted. */
  async once(): Promise<string> {
    const now = this.now();
    const name = `manual-${dayOf(now)}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}${ENDING}`;
    await this.write(name);
    return join(this.folder, name);
  }

  /**
   * Does nothing if today's is there. Nor without accounts: empty files must not push out the
   * good ones, should the accounts ever be lost.
   */
  async daily(hasAccounts: () => boolean): Promise<void> {
    const day = `daily-${dayOf(this.now())}${ENDING}`;
    if (existsSync(join(this.folder, day)) || !hasAccounts()) return;
    await this.write(day);
    const week = `weekly-${weekOf(this.now())}${ENDING}`;
    if (!existsSync(join(this.folder, week))) {
      copyFileSync(join(this.folder, day), join(this.folder, `${week}.tmp`));
      renameSync(join(this.folder, `${week}.tmp`), join(this.folder, week));
    }
    this.tidy('daily-', DAYS);
    this.tidy('weekly-', WEEKS);
  }

  /** Looks every hour, so it also catches up after the computer was switched off. */
  start(hasAccounts: () => boolean): () => void {
    const look = (): void =>
      void this.daily(hasAccounts).catch((error: Error) => console.error(`The backup has failed. Next try in an hour. ${error.message}`));
    look();
    const timer = setInterval(look, LOOK_MS);
    timer.unref();
    return () => clearInterval(timer);
  }

  private async write(name: string): Promise<void> {
    mkdirSync(this.folder, { recursive: true, mode: 0o700 });
    const target = join(this.folder, name);
    await backUp(this.place, target);
    // Made by root for the service, which goes on writing into the folder.
    if (process.getuid?.() === 0) {
      const { uid, gid } = statSync(this.place.file);
      for (const path of [this.folder, target]) chownSync(path, uid, gid);
    }
  }

  /** The names sort by date. */
  private tidy(start: string, keep: number): void {
    const files = readdirSync(this.folder).filter((name) => name.startsWith(start) && name.endsWith(ENDING));
    for (const name of files.sort().reverse().slice(keep)) rmSync(join(this.folder, name));
  }
}
