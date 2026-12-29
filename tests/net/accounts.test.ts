import { DEFAULT_WEAPON_RULES } from '../../src/weapons/weaponRules';
import { afterEach, describe, expect, it } from 'vitest';
import { matchMaker } from '@colyseus/core';
import { Accounts } from '../../server/accounts/Accounts';
import { MemoryStore } from '../../server/accounts/MemoryStore';
import { createGameServer } from '../../server/createServer';
import type { OnlineMatch } from '../../server/OnlineMatch';
import { DEFAULT_LOOK } from '../../src/characters/CharacterLook';
import type { AccountInfo, AccountKind, PublicConfig, Reward } from '../../src/net/accounts';
import { nameText } from '../../src/net/names';
import { NetClient, type NetClientEvents } from '../../src/net/NetClient';
import { PROTOCOL_VERSION, type JoinOptions, type MatchInfo, type RoomInfo } from '../../src/net/protocol';

const FAMILY: PublicConfig = { accounts: ['family'], signup: 'open', guests: 'alone', parentalControls: true, progression: true, lockItems: true, customNames: false, weapons: DEFAULT_WEAPON_RULES };
const PIN = '2468';
const PASSWORD = 'splash splash';

let port = 26_670;
let address = '';
let server: ReturnType<typeof createGameServer> | null = null;
let accounts: Accounts;
const connections: Player[] = [];

async function listen(config: Partial<PublicConfig> = {}, maxSlowCalls = 1000): Promise<void> {
  accounts = new Accounts(new MemoryStore(), { ...FAMILY, ...config });
  server = createGameServer({ maxRequests: 1000, maxSlowCalls, accounts });
  address = `http://localhost:${++port}`;
  await server.listen(port);
}

afterEach(async () => {
  for (const { net, closed } of connections.splice(0)) if (closed === null) await net?.leave().catch(() => {});
  await server?.gracefullyShutdown(false);
  server = null;
});

async function until(done: () => boolean): Promise<void> {
  const end = Date.now() + 10_000;
  while (!done()) {
    if (Date.now() > end) throw new Error('Waited too long');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

/** A browser without a screen, with its own cookie. */
class Player {
  cookie = '';
  account: AccountInfo | null = null;
  net: NetClient | null = null;
  room: RoomInfo | null = null;
  match: MatchInfo | null = null;
  reward: Reward | null = null;
  closed: string | null = null;

  readonly events: NetClientEvents = {
    onRoom: (info) => (this.room = info),
    onMatch: (info) => (this.match = info),
    onReward: (reward) => (this.reward = reward),
    onRoster: () => {},
    onSnapshot: () => {},
    onDropped: () => {},
    onRestored: () => {},
    onClosed: (message) => (this.closed = message),
  };

  async raw(path: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> {
    const response = await fetch(`${address}/api${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { origin: address, 'content-type': 'application/json', cookie: this.cookie, ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const cookie = response.headers.get('set-cookie');
    if (cookie) this.cookie = cookie.split(';')[0]!;
    return response;
  }

  async call(path: string, body?: unknown): Promise<Record<string, unknown>> {
    const response = await this.raw(path, body);
    const data = (await response.json()) as Record<string, unknown>;
    if (!response.ok) throw new Error(`${response.status}: ${String(data.error)}`);
    if (data.account) this.account = data.account as AccountInfo;
    return data;
  }

  static async signUp(user: string, animal = 0, kind: AccountKind = 'family'): Promise<Player> {
    const player = new Player();
    await player.call('/sign-up', { kind, user, password: PASSWORD, pin: kind === 'family' ? PIN : null, name: [0, animal], look: DEFAULT_LOOK });
    return player;
  }

  get profile(): string {
    return this.account!.profiles[0]!.id;
  }

  async ticket(pin: string | null = PIN): Promise<string> {
    return String((await this.call('/ticket', { profile: this.profile, pin })).ticket);
  }

  /** Opens a room, or enters the one with this code. */
  async enter(code: string | null, ticket: string | null, options: Partial<JoinOptions> = {}): Promise<RoomInfo> {
    const join: JoinOptions = { version: PROTOCOL_VERSION, ticket, name: [5, 5], look: DEFAULT_LOOK, ...options };
    this.net = code
      ? await NetClient.join(address, code, join, this.events)
      : await NetClient.create(address, join, this.events);
    connections.push(this);
    await until(() => this.room !== null);
    return this.room!;
  }
}

describe('accounts over HTTP', { timeout: 20_000 }, () => {
  it('keep the session in a cookie that scripts and other websites cannot use', async () => {
    await listen();
    const player = new Player();
    const body = { kind: 'family', user: ' Family_1 ', password: PASSWORD, pin: PIN, name: [0, 0], look: DEFAULT_LOOK };
    const response = await player.raw('/sign-up', body);
    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toMatch(/HttpOnly; SameSite=Strict/);
    expect(response.headers.get('set-cookie')).not.toContain('Secure');
    expect(await player.call('/me')).toMatchObject({ account: { user: 'family_1', hasPin: true } });
    const secure = await player.raw('/sign-in', { user: 'family_1', password: PASSWORD }, { 'x-forwarded-proto': 'https' });
    expect(secure.headers.get('set-cookie')).toContain('Secure');
    await player.call('/sign-out', {});
    expect(await player.call('/me')).toEqual({ account: null });
    expect(await player.call('/config')).toEqual(FAMILY);
  });

  it('refuse other websites and requests without an origin', async () => {
    await listen();
    const player = await Player.signUp('family');
    for (const origin of ['http://evil.example', 'null']) {
      expect((await player.raw('/me', undefined, { origin })).status).toBe(403);
      expect((await player.raw('/sign-out', {}, { origin })).status).toBe(403);
    }
    const bare = await fetch(`${address}/api/sign-out`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: player.cookie },
      body: '{}',
    });
    expect(bare.status).toBe(403);
    expect((await player.raw('/sign-out', '{}', { 'content-type': 'text/plain' })).status).toBe(400);
    expect((await player.call('/me')).account).not.toBeNull();
  });

  it('refuse nonsense', async () => {
    await listen();
    const player = await Player.signUp('family');
    const { profile } = player;
    const good = { kind: 'family', user: 'other', password: PASSWORD, pin: PIN, name: [0, 0], look: DEFAULT_LOOK };
    const bad: Array<[path: string, body: unknown]> = [
      ['/sign-up', { ...good, user: 'Anna Smith' }],
      ['/sign-up', { ...good, user: { $ne: 1 } }],
      ['/sign-up', { ...good, password: 'short' }],
      ['/sign-up', { ...good, pin: '12' }],
      ['/sign-up', { ...good, pin: null }],
      ['/sign-up', { ...good, name: '<b>Anna</b>' }],
      ['/sign-up', { ...good, kind: 'child' }],
      ['/sign-up', { ...good, kind: undefined }],
      ['/sign-up', '{'],
      ['/sign-up', '[]'],
      ['/sign-up', { ...good, extra: 'x'.repeat(5000) }],
      ['/profile/limits', { profile, together: 'sometimes', dailyMinutes: null, pin: PIN }],
      ['/profile/limits', { profile, together: 'always', dailyMinutes: 9999, pin: PIN }],
      ['/profile/change', { profile: "' OR 1=1", name: [0, 0], look: DEFAULT_LOOK }],
      ['/solo/beat', { match: 'x', playing: true }],
      ['/ticket', { profile, pin: 2468 }],
    ];
    for (const [path, body] of bad) expect((await player.raw(path, body)).status, JSON.stringify(body)).toBe(400);
    for (const path of ['/nothing', '/__proto__', '/constructor', '/toString']) {
      expect((await player.raw(path, {})).status, path).toBe(404);
    }
    const stranger = new Player();
    for (const path of ['/ticket', '/solo/start']) {
      expect((await stranger.raw(path, { profile, pin: PIN })).status).toBe(401);
    }
  });

  it('limit how often passwords can be tried', async () => {
    await listen({}, 3);
    const player = new Player();
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) {
      statuses.push((await player.raw('/sign-in', { user: `nobody${i}`, password: 'wrong' })).status);
    }
    expect(statuses).toEqual([401, 401, 401, 429, 429]);
  });

  it('do not show details when the database is gone, and play goes on without tickets', async () => {
    await listen();
    const player = await Player.signUp('family');
    accounts.store.session = () => Promise.reject(new Error('password=secret host=db'));
    const response = await player.raw('/ticket', { profile: player.profile, pin: PIN });
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('secret');
    expect((await player.raw('/config', undefined)).status).toBe(200);
  });
});

describe('entering rooms', { timeout: 20_000 }, () => {
  it.each([
    ['alone', false],
    ['none', false],
    ['all', true],
  ] as const)('guests: %s', async (guests, allowed) => {
    await listen({ guests });
    const guest = new Player();
    if (allowed) expect((await guest.enter(null, null)).members).toHaveLength(1);
    else await expect(guest.enter(null, null)).rejects.toThrow('sign in');
    await expect(new Player().enter(null, 'invented')).rejects.toThrow('try again');
  });

  it('takes name and look from the account, and every ticket once', async () => {
    await listen();
    const player = await Player.signUp('family', 7);
    const ticket = await player.ticket();
    const look = { ...DEFAULT_LOOK, hat: 'wizard' } as const;
    const room = await player.enter(null, ticket, { look });
    expect(room.members[0]).toMatchObject({ name: nameText([0, 7]), look: DEFAULT_LOOK });
    await expect(new Player().enter(room.code, ticket)).rejects.toThrow('try again');
    // Not later either.
    player.net!.send('profile', { name: [3, 3], look: { ...look, costume: 'cat' } });
    await until(() => player.room!.members[0]!.look.costume === 'cat');
    expect(player.room!.members[0]).toMatchObject({ name: nameText([3, 3]), look: { hat: 'costume' } });
  });

  it('needs a PIN in family accounts, but not in regular ones', async () => {
    await listen({ accounts: ['family', 'regular'] });
    const adult = await Player.signUp('adult', 0, 'regular');
    await adult.enter(null, await adult.ticket(null));
    const child = await Player.signUp('child', 1);
    await expect(child.ticket(null)).rejects.toThrow('PIN');
    await child.enter(adult.room!.code, await child.ticket());
  });

  it('follows new settings at once, without interrupting rooms', async () => {
    await listen({ guests: 'all' });
    const first = new Player();
    const { code } = await first.enter(null, null);
    accounts.configure({ ...FAMILY, guests: 'alone' });
    await expect(new Player().enter(code, null)).rejects.toThrow('sign in');
    expect(await first.call('/config')).toMatchObject({ guests: 'alone' });
    expect(first.closed).toBeNull();
    accounts.configure({ ...FAMILY, guests: 'all' });
    expect((await new Player().enter(code, null)).members).toHaveLength(2);
  });

  it('gives nothing about accounts away to others', async () => {
    await listen();
    const [a, b] = [await Player.signUp('family_a'), await Player.signUp('family_b', 1)];
    await a.enter(null, await a.ticket());
    await b.enter(a.room!.code, await b.ticket());
    await until(() => a.room!.members.length === 2);
    const known = JSON.stringify(a.room);
    for (const secret of ['family_b', b.profile, b.cookie]) expect(known).not.toContain(secret);
  });
});

describe('looking after a room', { timeout: 20_000 }, () => {
  it('lets players ask the host, who alone sees how many did', async () => {
    await listen({ guests: 'all' });
    const [host, b, c, d] = [new Player(), new Player(), new Player(), new Player()];
    const { code } = await host.enter(null, null);
    for (const player of [b, c, d]) await player.enter(code, null);
    const target = d.room!.you;
    b.net!.send('report', target);
    b.net!.send('report', target);
    c.net!.send('report', target);
    const seen = (player: Player) => player.room!.members.find(({ id }) => id === target)!;
    await until(() => seen(host).reports === 2);
    await until(() => seen(c).reported);
    expect(seen(host).reported).toBe(false);
    for (const player of [b, d]) expect(seen(player).reports).toBe(0);
    expect(seen(d).reported).toBe(false);
    // The host cannot be reported to the host.
    b.net!.send('report', host.room!.you);
    await b.net!.leave();
    await until(() => seen(host).reports === 1);
    expect(host.room!.members.find(({ id }) => id === host.room!.you)!.reports).toBe(0);
  });

  it('keeps removed accounts out, but leaves the room open for others', async () => {
    await listen();
    const [host, rude, kind] = [await Player.signUp('host'), await Player.signUp('rude', 1), await Player.signUp('kind', 2)];
    const { code } = await host.enter(null, await host.ticket());
    await rude.enter(code, await rude.ticket());
    host.net!.send('remove', rude.room!.you);
    await until(() => rude.closed !== null);
    expect(rude.closed).toContain('removed');
    // The same family, but with another browser.
    const again = new Player();
    await again.call('/sign-in', { user: 'rude', password: PASSWORD });
    void again.enter(code, await again.ticket()).catch(() => {});
    await until(() => again.closed !== null);
    expect(again.closed).toContain('removed');
    expect(again.room).toBeNull();
    expect(host.room!.members).toHaveLength(1);
    expect(host.room!.locked).toBe(false);
    await kind.enter(code, await kind.ticket());
    await until(() => host.room!.members.length === 2);
  });
});

describe('matches with an account', { timeout: 20_000 }, () => {
  it('count, also for someone who leaves early', async () => {
    await listen();
    const [a, b] = [await Player.signUp('family_a'), await Player.signUp('family_b', 1)];
    await a.enter(null, await a.ticket());
    await b.enter(a.room!.code, await b.ticket());
    a.net!.send('start', null);
    await until(() => b.match !== null);
    const saved: string[] = [];
    const { changeProfile } = accounts.store;
    accounts.store.changeProfile = (id, change) => {
      saved.push(id);
      return changeProfile.call(accounts.store, id, change);
    };
    await b.net!.leave();
    await until(() => saved.length === 1);
    expect(saved).toEqual([b.profile]);
  });

  it('are rewarded when they end, and the room can play again', async () => {
    await listen();
    const [a, b] = [await Player.signUp('family_a'), await Player.signUp('family_b', 1)];
    const { code } = await a.enter(null, await a.ticket());
    await b.enter(code, await b.ticket());
    a.net!.send('configure', { map: 'playground', mode: 'splash-battle', minutes: 3, botCount: 0, botLevel: 'easy', weapons: null, hitZones: false });
    a.net!.send('start', null);
    await until(() => a.match !== null && b.match !== null);
    expect(a.match!.match).toBe(1);

    // The shortest match takes minutes, so the test moves its clock on.
    const { match } = matchMaker.getLocalRoomById(code) as unknown as { match: OnlineMatch };
    const { world } = match as unknown as { world: { match: { phase: string; secondsLeft: number } } };
    for (let i = 0; world.match.phase !== 'over' && !(world.match.phase === 'running' && world.match.secondsLeft <= 1); i++) {
      for (const id of ['p1', 'p2']) match.receive(id, { first: i, frames: [[0, 0, 0, -1, 0]] });
      match.step();
    }

    await until(() => a.reward !== null && b.reward !== null);
    expect(a.reward!.after.together).toBe(a.reward!.before.together + 1);
    expect(b.reward!.after.together).toBe(b.reward!.before.together + 1);
    await until(() => a.room!.playing === false && b.room!.playing === false);
    a.match = null;
    a.net!.send('start', null);
    await until(() => (a.match as MatchInfo | null)?.match === 2);
  });

  it.each([
    ['playing together is switched off', async (parent: Player, child: Player) =>
      void (await parent.call('/profile/limits', { profile: child.profile, together: 'never', dailyMinutes: null, pin: PIN }))],
    ['their profile is deleted', async (_parent: Player, child: Player) => void (await child.call('/delete-account', { secret: PIN }))],
  ])('do not begin with someone for whom, since they came in, %s', async (_name, change) => {
    await listen();
    const [a, b] = [await Player.signUp('family_a'), await Player.signUp('family_b', 1)];
    await a.enter(null, await a.ticket());
    await b.enter(a.room!.code, await b.ticket());
    // From another device.
    const parent = new Player();
    await parent.call('/sign-in', { user: 'family_b', password: PASSWORD });
    await change(parent, b);
    a.net!.send('start', null);
    await until(() => a.match !== null && b.closed !== null);
    expect(b.closed).toContain('switched off');
    expect(b.match).toBeNull();
    expect(a.match!.roster.filter(({ bot }) => !bot)).toHaveLength(1);
  });

  it.each([['before the start'], ['while the settings are checked']])(
    'do not begin with a child who may not play and lost the connection %s',
    async (when) => {
      await listen();
      const [a, b] = [await Player.signUp('family_a'), await Player.signUp('family_b', 1)];
      await a.enter(null, await a.ticket());
      await b.enter(a.room!.code, await b.ticket());
      await b.call('/profile/limits', { profile: b.profile, together: 'never', dailyMinutes: null, pin: PIN });
      const { token } = b.net!;
      const { room } = b.net as unknown as {
        room: { reconnection: { enabled: boolean }; connection: { transport: { ws: { close(): void } } } };
      };
      room.reconnection.enabled = false;
      const breakConnection = async (): Promise<void> => {
        room.connection.transport.ws.close();
        await until(() => a.room!.members.some(({ away }) => away));
      };
      if (when === 'before the start') await breakConnection();
      else {
        const check = accounts.togetherRefusal.bind(accounts);
        let broken: Promise<void> | null = null;
        accounts.togetherRefusal = async (profile) => {
          await (broken ??= breakConnection());
          return check(profile);
        };
      }

      a.net!.send('start', null);
      await until(() => a.match !== null);
      expect(a.match!.roster.filter(({ bot }) => !bot)).toHaveLength(1);
      await until(() => a.room!.members.length === 1);
      await expect(NetClient.resume(address, token, new Player().events, { tries: 1 })).rejects.toThrow();
    },
  );

  it('do not begin with a child whose settings cannot be checked', async () => {
    await listen({ guests: 'all' });
    const [a, b] = [new Player(), await Player.signUp('family_b', 1)];
    await a.enter(null, null);
    await b.enter(a.room!.code, await b.ticket());
    accounts.togetherRefusal = () => Promise.reject(new Error('no database'));
    a.net!.send('start', null);
    await until(() => a.match !== null && b.closed !== null);
    expect(b.closed).toContain('cannot be checked');
  });

  it('do not begin with someone whose time is up', async () => {
    await listen();
    const [a, b] = [await Player.signUp('family_a'), await Player.signUp('family_b', 1)];
    await b.call('/profile/limits', { profile: b.profile, together: 'always', dailyMinutes: 15, pin: PIN });
    await a.enter(null, await a.ticket());
    await b.enter(a.room!.code, await b.ticket());
    const long = { seconds: 1000, soaks: 0, targets: 0, tiles: 0, won: false, finished: true, together: true };
    await accounts.finishTogether(b.profile, long);
    a.net!.send('start', null);
    await until(() => a.match !== null && b.closed !== null);
    expect(b.closed).toContain('tomorrow');
    expect(b.match).toBeNull();
    expect(a.match!.roster.filter(({ bot }) => !bot)).toHaveLength(1);
    await until(() => a.room!.members.length === 1);
  });
});

describe('typed names in rooms', () => {
  it('are shown only if the server allows them', async () => {
    for (const customNames of [true, false]) {
      await listen({ guests: 'all', customNames });
      const guest = new Player();
      const room = await guest.enter(null, null, { name: 'Alex' });
      const [name] = room.members.map((member) => member.name);
      if (customNames) expect(name).toBe('Alex');
      else expect(name).toMatch(/^\w+ \w+$/);
      await guest.net!.leave();
      connections.length = 0;
      await server!.gracefullyShutdown(false);
      server = null;
    }
  });
});
