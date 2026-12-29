import { afterEach, describe, expect, it, vi } from 'vitest';
import { APP_ID } from '../../src/app';
import { DEFAULT_LOOK } from '../../src/characters/CharacterLook';
import { OnlinePlay, type OnlinePlayEvents } from '../../src/net/OnlinePlay';
import { SERVER_PATH } from '../../src/net/protocol';
import { createGameServer } from '../../server/createServer';

const PORT = 25_640;

/** Stands in for the website: without the path to the game server in front. */
vi.mock('../../src/net/protocol', async (original) => ({
  ...(await original<typeof import('../../src/net/protocol')>()),
  SERVER_PATH: '',
}));

function player(): { online: OnlinePlay; heard: string[] } {
  const heard: string[] = [];
  const events = new Proxy({} as OnlinePlayEvents, { get: (_, name) => () => heard.push(String(name)) });
  return { online: new OnlinePlay(events, 0), heard };
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe('coming back to a room', () => {
  const storage = new Map<string, string>();
  vi.stubGlobal('window', { location: { origin: `http://localhost:${PORT}` } });
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
    removeItem: (key: string) => void storage.delete(key),
  });
  const server = createGameServer({ maxRequests: 1000 });

  afterEach(async () => {
    await server.gracefullyShutdown(false);
    vi.unstubAllGlobals();
  });

  it('that is no longer wanted disturbs nothing', async () => {
    expect(SERVER_PATH).toBe('');
    await server.listen(PORT);
    const old = player();
    await old.online.create(null, [0, 0], DEFAULT_LOOK);
    const token = storage.get(`${APP_ID}-room`)!;
    expect(token).toBeTruthy();
    // A closed page neither says goodbye nor tries again.
    const { room } = (old.online as unknown as { client: { room: {
      reconnection: { enabled: boolean };
      connection: { transport: { ws: { close(): void } } };
    } } }).client;
    room.reconnection.enabled = false;
    room.connection.transport.ws.close();
    await wait(300);
    // The closed page never heard that, so it still has the token.
    storage.set(`${APP_ID}-room`, token);

    // The page is loaded again, and the player chooses something else while the request is on its way.
    const again = player();
    let wanted = true;
    const resumed = again.online.resume(() => wanted);
    wanted = false;
    await resumed;
    await wait(300);
    expect(again.heard).toEqual([]);
    expect(again.online.isConnected).toBe(false);
  });
});
