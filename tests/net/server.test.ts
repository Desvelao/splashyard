import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WebSocket as StrictSocket } from 'ws';
import { APP_ID } from '../../src/app';
import { DEFAULT_LOOK } from '../../src/characters/CharacterLook';
import { GAME_MODES } from '../../src/game-modes/modes';
import { MAPS } from '../../src/maps/maps';
import { nameText } from '../../src/net/names';
import { NetClient, type NetClientEvents } from '../../src/net/NetClient';
import { NetWorld, type NetEvents } from '../../src/net/NetWorld';
import {
  ONLINE,
  PROTOCOL_VERSION,
  type InputFrame,
  type JoinOptions,
  type MatchInfo,
  type MatchSnapshot,
  type RoomInfo,
} from '../../src/net/protocol';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { createGameServer } from '../../server/createServer';
import { isSameSite } from '../../server/origin';
import { readConfig, readJoin, readPacket } from '../../server/validation';
import { IDLE, STAND } from '../helpers';

/** A new port for every server, because the old ones take a moment to close. */
let port = 25_670;
let address = '';
const join = (adjective = 0, animal = 0): JoinOptions => ({
  version: PROTOCOL_VERSION,
  ticket: null,
  name: [adjective, animal],
  look: DEFAULT_LOOK,
});

/** A browser without a screen. */
class TestClient {
  net!: NetClient;
  room: RoomInfo | null = null;
  match: MatchInfo | null = null;
  snapshot: MatchSnapshot | null = null;
  closed: string | null = null;
  drops = 0;
  restored = 0;
  world: NetWorld | null = null;

  readonly events: NetClientEvents = {
    onRoom: (info) => (this.room = info),
    onMatch: (info) => (this.match = info),
    onRoster: (roster) => this.world?.setRoster(roster),
    onSnapshot: (snapshot) => {
      this.snapshot = snapshot;
      this.world?.receive(snapshot);
    },
    onReward: () => {},
    onDropped: () => this.drops++,
    onRestored: () => this.restored++,
    onClosed: (message) => (this.closed = message),
  };

  static async host(options = join()): Promise<TestClient> {
    const client = new TestClient();
    client.net = await NetClient.create(address, options, client.events);
    await until(() => client.room !== null);
    return client;
  }

  static async guest(code: string, options = join(1, 1)): Promise<TestClient> {
    const client = new TestClient();
    client.net = await NetClient.join(address, code, options, client.events);
    await until(() => client.room !== null);
    return client;
  }

  get code(): string {
    return this.room!.code;
  }

  /** Breaks the connection without saying goodbye. */
  breakConnection(): void {
    (this.net as unknown as { room: { connection: { transport: { ws: { close(): void } } } } }).room.connection.transport.ws.close();
  }

  sendAnything(type: string, message: unknown): void {
    (this.net as unknown as { room: { send(type: string, message: unknown): void } }).room.send(type, message);
  }

  async enterMatch(): Promise<NetWorld> {
    const { map, mode } = this.match!;
    this.world = new NetWorld(
      await MAPS.find(({ id }) => id === map)!.load(),
      GAME_MODES.find(({ id }) => id === mode)!,
      await PhysicsWorld.create(),
      new Proxy({} as NetEvents, { get: () => () => {} }),
      this.match!,
      (packet) => this.net.send('input', packet),
    );
    return this.world;
  }
}

async function until(done: () => boolean, seconds = 10): Promise<void> {
  const end = Date.now() + seconds * 1000;
  while (!done()) {
    if (Date.now() > end) throw new Error('Waited too long');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe('reading what browsers send', () => {
  const frame: InputFrame = [1, 0, 0, -1, 0];

  it('accepts good input', () => {
    expect(readPacket({ first: 0, frames: [frame] })).toEqual({ first: 0, frames: [frame] });
    expect(readJoin(join())).toEqual(join());
  });

  it.each([
    ['nothing', null],
    ['text', 'hello'],
    ['a list', []],
    ['no frames', { first: 0, frames: [] }],
    ['too many frames', { first: 0, frames: Array.from({ length: 31 }, () => frame) }],
    ['a negative number', { first: -1, frames: [frame] }],
    ['a broken number', { first: NaN, frames: [frame] }],
    ['a short frame', { first: 0, frames: [[1, 0, 0]] }],
    ['an endless angle', { first: 0, frames: [[1, Infinity, 0, -1, 0]] }],
    ['a missing angle', { first: 0, frames: [[1, NaN, 0, -1, 0]] }],
    ['a view beyond the zenith', { first: 0, frames: [[1, 0, 91, -1, 0]] }],
    ['unknown keys', { first: 0, frames: [[512, 0, 0, -1, 0]] }],
    ['a fraction as weapon', { first: 0, frames: [[1, 0, 0, 1.5, 0]] }],
    ['an object as key', { first: 0, frames: [[{ valueOf: 1 }, 0, 0, -1, 0]] }],
  ])('refuses %s', (_name, message) => {
    expect(readPacket(message)).toBeNull();
  });

  it('refuses typed names, other versions and unknown games', () => {
    expect(readJoin({ ...join(), name: '<script>' })).toBeNull();
    expect(readJoin({ ...join(), name: ' Alex ' })).toBeNull();
    // Whether a typed name may be used is up to the room.
    expect(readJoin({ ...join(), name: 'Alex' })!.name).toBe('Alex');
    expect(readJoin({ ...join(), name: [0, 999] })).toBeNull();
    expect(readJoin({ ...join(), name: ['0', 0] })).toBeNull();
    expect(readJoin({ ...join(), version: 99 })).toBeNull();
    const good = { map: 'backyard', mode: 'team-splash', minutes: 3, botCount: null, botLevel: 'hard' as const, weapons: null, hitZones: false };
    expect(readConfig(good)).toEqual(good);
    // Presets can change at any time, so an unknown one is no mistake.
    for (const more of [{ botCount: 7 }, { weapons: 'Gone' }, { weapons: ['slingshot'] }, { hitZones: true }]) expect(readConfig({ ...good, ...more })).toEqual({ ...good, ...more });
    for (const bad of [{ map: '../secret' }, { mode: 'practice' }, { minutes: 9999 }, { botCount: 8 }, { botCount: -1 }, { botCount: 1.5 }, { botCount: '2' }, { botCount: undefined }, { weapons: [] }, { weapons: ['cannon'] }, { weapons: 'x'.repeat(30) }, { weapons: undefined }, { botLevel: 'angry' }, { botLevel: undefined }, { hitZones: 1 }, { hitZones: undefined }]) {
      expect(readConfig({ ...good, ...bad })).toBeNull();
    }
  });

  it('replaces unknown costumes', () => {
    expect(readJoin({ ...join(), look: { costume: '<script>' } })!.look).toEqual(DEFAULT_LOOK);
  });

  it('knows other websites', () => {
    const from = (origin: string | null, host = 'localhost:5173') =>
      isSameSite(new Headers({ host, ...(origin !== null && { origin }) }));
    expect(from('http://localhost:5173')).toBe(true);
    expect(from('http://evil.example')).toBe(false);
    expect(from('http://localhost:9999')).toBe(false);
    expect(from('null')).toBe(false);
    expect(from(null)).toBe(true);
  });
});

describe('game server', { timeout: 20_000 }, () => {
  let server: ReturnType<typeof createGameServer>;
  const clients: TestClient[] = [];
  const listen = async (): Promise<void> => {
    address = `http://localhost:${++port}`;
    await server.listen(port);
  };
  const host = async (options?: JoinOptions) => {
    const client = await TestClient.host(options);
    clients.push(client);
    return client;
  };
  const guest = async (code: string, options?: JoinOptions) => {
    const client = await TestClient.guest(code, options);
    clients.push(client);
    return client;
  };

  beforeEach(async () => {
    server = createGameServer({ maxRequests: 1000 });
    await listen();
  });

  afterEach(async () => {
    for (const client of clients.splice(0)) if (client.closed === null) await client.net.leave().catch(() => {});
    await server.gracefullyShutdown(false);
  });

  describe('rooms', () => {
    it('are created with a code and joined with it', async () => {
      const a = await host();
      expect(a.code).toMatch(/^[BCDFGHJKLMNPQRSTVWXZ]{6}$/);
      const b = await guest(a.code);
      await until(() => a.room!.members.length === 2);
      expect(a.room!.members.map(({ name }) => name)).toEqual([nameText([0, 0]), nameText([1, 1])]);
      expect(b.room!.host).toBe(a.room!.you);
      expect(new Set(a.room!.members.map(({ team }) => team)).size).toBe(2);
    });

    it('cannot be found without the code', async () => {
      await host();
      await expect(guest('XXXXXX')).rejects.toThrow('no room with this code');
      const post = (method: string, room: string) =>
        fetch(`${address}/matchmake/${method}/${room}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(join()),
        });
      for (const method of ['join', 'joinOrCreate', 'query']) {
        expect((await post(method, APP_ID)).ok, method).toBe(false);
      }
      for (const path of ['/matchmake', `/matchmake/${APP_ID}`, '/rooms']) {
        expect((await fetch(address + path)).status, path).toBe(404);
      }
    });

    it('are closed to other websites', async () => {
      const response = await fetch(`${address}/matchmake/create/${APP_ID}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'http://evil.example' },
        body: JSON.stringify(join()),
      });
      expect(response.ok).toBe(false);
      const status = await new Promise((resolve) => {
        const socket = new StrictSocket(`ws://localhost:${port}/x/y?sessionId=z`, { origin: 'http://evil.example' });
        socket.on('unexpected-response', (_request, answer) => resolve(answer.statusCode));
        socket.on('error', () => {});
      });
      expect(status).toBe(403);
    });

    it('take at most eight people, with different names', async () => {
      const a = await host();
      for (let i = 0; i < 7; i++) await guest(a.code, join(0, 0));
      await until(() => a.room!.members.length === 8);
      expect(new Set(a.room!.members.map(({ name }) => name)).size).toBe(8);
      expect(a.room!.members.filter(({ team }) => team === 'blue')).toHaveLength(4);
      await expect(guest(a.code)).rejects.toThrow('locked or full');
    });

    it('are not shown as locked only because they are full', async () => {
      const a = await host();
      const others = [];
      for (let i = 0; i < 7; i++) others.push(await guest(a.code, join(0, 0)));
      await until(() => a.room!.members.length === 8);
      expect(a.room!.locked).toBe(false);
      await others[0]!.net.leave();
      await until(() => a.room!.members.length === 7);
      expect(a.room!.locked).toBe(false);
      await guest(a.code);
      // Locked by the host, it stays so when a place gets free.
      a.net.send('lock', true);
      await until(() => a.room!.locked);
      await others[1]!.net.leave();
      await until(() => a.room!.members.length === 7);
      expect(a.room!.locked).toBe(true);
      await expect(guest(a.code)).rejects.toThrow('locked or full');
    });

    it('only the host can choose, lock, start and remove', async () => {
      const a = await host();
      const b = await guest(a.code);
      const config = { map: 'backyard', mode: 'team-splash', minutes: 3, botCount: 0, botLevel: 'hard' as const, weapons: null, hitZones: false };
      b.net.send('configure', config);
      b.net.send('start', null);
      b.net.send('lock', true);
      b.net.send('remove', a.room!.you);
      await wait(300);
      expect(a.room!.config.map).toBe('playground');
      expect(a.room!.playing).toBe(false);
      expect(a.closed).toBeNull();

      a.net.send('configure', config);
      await until(() => b.room!.config.map === 'backyard');
      a.net.send('remove', b.room!.you);
      await until(() => b.closed !== null);
      expect(b.closed).toContain('removed');
      // Gone at once, and without a way back.
      await until(() => a.room!.members.length === 1);
      const { token } = b.net;
      await expect(NetClient.resume(address, token, new TestClient().events, { tries: 1 })).rejects.toThrow();
      // The room is locked now, so the same person cannot simply come back.
      await expect(guest(a.code)).rejects.toThrow('locked or full');
      a.net.send('lock', false);
      await until(() => !a.room!.locked);
      await guest(a.code);
    });

    it('let the host remove somebody whose connection is lost, for good', async () => {
      const a = await host();
      const b = await guest(a.code);
      const { token } = b.net;
      (b.net as unknown as { room: { reconnection: { enabled: boolean } } }).room.reconnection.enabled = false;
      b.breakConnection();
      await until(() => a.room!.members.some(({ away }) => away));
      a.net.send('remove', a.room!.members.find(({ away }) => away)!.id);
      // Gone at once, not only after the time for coming back.
      await until(() => a.room!.members.length === 1);
      await expect(NetClient.resume(address, token, new TestClient().events, { tries: 1 })).rejects.toThrow();
      await expect(guest(a.code)).rejects.toThrow('locked or full');
    });

    it('get a new host when the host leaves', async () => {
      const a = await host();
      const b = await guest(a.code);
      await a.net.leave();
      await until(() => b.room!.members.length === 1);
      expect(b.room!.host).toBe(b.room!.you);
    });

    it('limits how often codes can be tried', async () => {
      await server.gracefullyShutdown(false);
      server = createGameServer({ maxRequests: 5 });
      await listen();
      const answers: string[] = [];
      for (let i = 0; i < 8; i++) await guest('XXXXXX').catch((error: Error) => answers.push(error.message));
      expect(answers.slice(0, 5).every((text) => text.includes('no room'))).toBe(true);
      expect(answers.slice(5).every((text) => text.includes('Too many tries'))).toBe(true);
    });
  });

  describe('matches', () => {
    it('are the same for everybody, and can be left and joined', async () => {
      const a = await host();
      const b = await guest(a.code);
      a.net.send('configure', { map: 'playground', mode: 'team-splash', minutes: 3, botCount: null, botLevel: 'hard' as const, weapons: null, hitZones: false });
      a.net.send('start', null);
      await until(() => a.match !== null && b.match !== null && a.snapshot !== null);
      expect(a.match!.roster).toEqual(b.match!.roster);
      expect(a.match!.roster).toHaveLength(6);
      expect(a.match!.you).not.toBe(b.match!.you);
      expect(a.room!.playing).toBe(true);

      const c = await guest(a.code, join(2, 2));
      await until(() => c.match !== null);
      expect(c.match!.roster).toHaveLength(7);
      await c.net.leave();
      await until(() => a.room!.members.length === 2);
    });

    it('move players over a real connection', { timeout: 30_000 }, async () => {
      const a = await host();
      const b = await guest(a.code);
      a.net.send('configure', { map: 'playground', mode: 'splash-battle', minutes: 3, botCount: 0, botLevel: 'hard' as const, weapons: null, hitZones: false });
      a.net.send('start', null);
      await until(() => a.match !== null && b.match !== null);
      const [mine, theirs] = [await a.enterMatch(), await b.enterMatch()];
      await until(() => mine.match.phase === 'running', 15);
      const start = { ...mine.player.movement.position };
      const timer = setInterval(() => {
        mine.step({ ...STAND, forward: 1 }, IDLE, 1 / 60);
        theirs.step(STAND, IDLE, 1 / 60);
        for (const world of [mine, theirs]) world.frame(1 / 60);
      }, 1000 / 60);
      await wait(1500);
      clearInterval(timer);
      const { position } = mine.player.movement;
      expect(Math.hypot(position.x - start.x, position.z - start.z)).toBeGreaterThan(2);
      expect(mine.corrections.largest).toBeLessThan(0.5);
      await wait(400);
      theirs.frame(1 / 60);
      const seen = theirs.characters.find(({ competitor }) => competitor.id === a.match!.you)!;
      expect(Math.hypot(seen.position.x - position.x, seen.position.z - position.z)).toBeLessThan(0.5);
    });
  });

  describe('lost connections', () => {
    it('are repaired by themselves', { timeout: 30_000 }, async () => {
      const a = await host();
      const b = await guest(a.code);
      a.net.send('start', null);
      await until(() => b.match !== null);
      const you = b.match!.you;
      b.match = null;
      b.breakConnection();
      await until(() => a.room!.members.some(({ away }) => away));
      await until(() => b.restored === 1);
      await until(() => b.match !== null);
      expect(b.match!.you).toBe(you);
      expect(a.room!.members.some(({ away }) => away)).toBe(false);
      expect(b.closed).toBeNull();
    });

    it('can be resumed after loading the page again, but only once and with the token', async () => {
      const a = await host();
      const b = await guest(a.code);
      const { token } = b.net;
      const you = b.room!.you;
      // A closed page neither says goodbye nor tries again.
      (b.net as unknown as { room: { reconnection: { enabled: boolean } } }).room.reconnection.enabled = false;
      b.breakConnection();
      await until(() => a.room!.members.some(({ away }) => away));

      const wrong = new TestClient();
      await expect(NetClient.resume(address, `${a.code}:wrong`, wrong.events, { tries: 1 })).rejects.toThrow();
      const back = new TestClient();
      clients.push(back);
      back.net = await NetClient.resume(address, token, back.events);
      await until(() => back.room !== null);
      expect(back.room!.you).toBe(you);
      await expect(NetClient.resume(address, token, wrong.events, { tries: 1 })).rejects.toThrow();
    });
  });

  it('a page that loads faster than the server notices the old connection still comes back', async () => {
    const a = await host();
    const b = await guest(a.code);
    const { token } = b.net;
    const you = b.room!.you;
    (b.net as unknown as { room: { reconnection: { enabled: boolean } } }).room.reconnection.enabled = false;
    // The old connection only ends after the first try.
    setTimeout(() => b.breakConnection(), 700);
    const back = new TestClient();
    clients.push(back);
    back.net = await NetClient.resume(address, token, back.events);
    await until(() => back.room !== null);
    expect(back.room!.you).toBe(you);
    expect(a.room!.members).toHaveLength(2);
  });

  it('a page can be loaded again after a connection was repaired by itself', async () => {
    const a = await host();
    const b = await guest(a.code);
    const you = b.room!.you;
    // What the game does: it keeps the token of the repaired connection.
    let kept = b.net.token;
    b.events.onRestored = () => {
      kept = b.net.token;
      b.restored++;
    };
    b.breakConnection();
    await until(() => b.restored === 1);
    (b.net as unknown as { room: { reconnection: { enabled: boolean } } }).room.reconnection.enabled = false;
    b.breakConnection();
    const back = new TestClient();
    clients.push(back);
    back.net = await NetClient.resume(address, kept, back.events);
    await until(() => back.room !== null);
    expect(back.room!.you).toBe(you);
  });

  it('coming back can be called off', async () => {
    const events = new TestClient().events;
    let wanted = true;
    setTimeout(() => (wanted = false), 200);
    const start = Date.now();
    await expect(NetClient.resume(address, 'XXXXXX:nothing', events, { wanted: () => wanted })).rejects.toThrow();
    expect(Date.now() - start).toBeLessThan(3000);
  });

  it('the browser keeps trying for as long as the server keeps the place', async () => {
    const a = await host();
    const { reconnection } = (a.net as unknown as { room: { reconnection: {
      maxRetries: number; minDelay: number; maxDelay: number; delay: number; backoff(attempt: number, delay: number): number;
    } } }).room;
    let waited = 0;
    for (let i = 1; i <= reconnection.maxRetries; i++) {
      waited += Math.min(reconnection.maxDelay, Math.max(reconnection.minDelay, reconnection.backoff(i, reconnection.delay)));
    }
    expect(waited).toBeGreaterThanOrEqual(ONLINE.reconnectSeconds * 1000);
  });

  describe('misbehaving browsers', () => {
    it('are sent away after too much nonsense, and nobody else notices', async () => {
      const a = await host();
      const b = await guest(a.code);
      a.net.send('start', null);
      await until(() => a.snapshot !== null);
      for (const message of [null, 'x', { first: 0, frames: 'no' }, { first: 1e99, frames: [[]] }, [], 7, {}]) {
        b.sendAnything('input', message);
      }
      b.sendAnything('teleport', { x: 0, y: 50, z: 0 });
      b.sendAnything('__proto__', { admin: true });
      b.sendAnything('score', 9999);
      b.sendAnything('configure', { map: '../../etc/passwd' });
      b.sendAnything('start', null);
      await until(() => b.closed !== null || b.drops > 0);
      const { tick } = a.snapshot!;
      await until(() => a.snapshot!.tick > tick + 30);
      expect(a.closed).toBeNull();
      expect(a.snapshot!.scores?.stats.every(([, points]) => points === 0) ?? true).toBe(true);
    });

    it('are not sent away for the burst after a stalled connection', async () => {
      const a = await host();
      const b = await guest(a.code);
      const packet = (i: number) => ({ first: 2 * i, frames: [[0, 0, 0, -1, 0], [0, 0, 0, -1, 0]] });
      // Nine seconds of input at once, then as usual.
      for (let i = 0; i < 270; i++) b.sendAnything('input', packet(i));
      for (let i = 270; i < 330; i++) {
        b.sendAnything('input', packet(i));
        await wait(33);
      }
      b.net.send('team', null);
      const team = a.room!.members[1]!.team;
      await until(() => a.room!.members[1]!.team !== team);
      expect(b.drops).toBe(0);
      expect(b.closed).toBeNull();
    });

    it('are sent away for input that keeps coming much too fast', async () => {
      const a = await host();
      const b = await guest(a.code);
      const send = setInterval(() => {
        for (let i = 0; i < 25; i++) b.sendAnything('input', { first: 0, frames: [[0, 0, 0, -1, 0]] });
      }, 100);
      await until(() => b.closed !== null || b.drops > 0).finally(() => clearInterval(send));
      expect(a.closed).toBeNull();
    });

    it('are sent away for sending far too much', async () => {
      const a = await host();
      const b = await guest(a.code);
      for (let i = 0; i < 500; i++) b.sendAnything('input', { first: i, frames: [[0, 0, 0, -1, 0]] });
      await until(() => b.closed !== null || b.drops > 0);
      expect(a.closed).toBeNull();
    });

    it('cannot send huge messages', async () => {
      const a = await host();
      const b = await guest(a.code);
      b.sendAnything('profile', { text: 'x'.repeat(100_000) });
      await until(() => b.closed !== null || b.drops > 0);
      expect(a.closed).toBeNull();
    });
  });

  it('tells players only what they need to know about each other', async () => {
    const a = await host();
    const b = await guest(a.code);
    a.net.send('start', null);
    await until(() => a.snapshot !== null && a.match !== null);
    const known = JSON.stringify([a.room, a.match, a.snapshot]);
    const secrets = [b.net.token, (b.net as unknown as { room: { sessionId: string } }).room.sessionId, '127.0.0.1', '::1'];
    for (const secret of secrets) expect(known).not.toContain(secret);
  });
});
