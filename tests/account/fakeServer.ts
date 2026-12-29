/** Stands in for the server in tests of the account in the browser. */
import { vi } from 'vitest';
import type { AccountInfo, ProfileInfo, PublicConfig } from '../../src/net/accounts';
import { DEFAULT_LOOK } from '../../src/characters/CharacterLook';
import { NO_PROGRESS } from '../../src/progress/progress';
import { DEFAULT_WEAPON_RULES } from '../../src/weapons/weaponRules';

export const CONFIG: PublicConfig = { accounts: ['family'], signup: 'open', guests: 'all', parentalControls: true, progression: true, lockItems: true, customNames: false, weapons: DEFAULT_WEAPON_RULES };

export const profile = (changes: Partial<ProfileInfo> = {}): ProfileInfo => ({
  id: 'one', name: [0, 0], look: DEFAULT_LOOK, progress: NO_PROGRESS, together: 'ask', dailyMinutes: null, secondsLeft: null, ...changes,
});

export const family = (...profiles: ProfileInfo[]): AccountInfo => ({
  user: 'family', kind: 'family', hasPin: true, controlled: true, profiles,
});

export class FakeServer {
  /** False: nothing answers. */
  up = true;
  /** Paths that were asked for, in order. */
  readonly asked: string[] = [];
  account: AccountInfo | null = null;
  /** Answers other than the usual ones: a status and a body. */
  readonly answers: Record<string, () => [number, unknown]> = {};

  constructor() {
    vi.stubGlobal('fetch', async (address: string) => {
      const path = address.replace(/^.*\/api/, '');
      this.asked.push(path);
      if (!this.up) throw new TypeError('no connection');
      const usual: Record<string, () => [number, unknown]> = {
        '/config': () => [200, CONFIG],
        '/me': () => [200, { account: this.account }],
      };
      const [status, body] = (this.answers[path] ?? usual[path] ?? (() => [404, { error: 'unknown' }]))();
      return new Response(JSON.stringify(body), { status });
    });
  }
}
