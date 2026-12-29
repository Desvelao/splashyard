import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Account } from '../../src/account/Account';
import { Settings } from '../../src/settings/Settings';
import { family, FakeServer, profile } from './fakeServer';

let server: FakeServer;
const account = (): Account => new Account(new Settings(), () => {}, () => {});

beforeEach(() => {
  vi.useFakeTimers();
  server = new FakeServer();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a page that was opened while the server did not answer', () => {
  beforeEach(() => {
    server.up = false;
    server.account = family(profile({ together: 'never' }));
  });

  it('lets nobody into a room as a guest', async () => {
    const one = account();
    await one.load();
    await expect(one.ticket(null)).rejects.toThrow('cannot be reached');
  });

  it('asks again before joining, and then knows the limits', async () => {
    const one = account();
    await one.load();
    server.up = true;
    server.answers['/ticket'] = () => [403, { error: 'Playing together is switched off for you.' }];
    await expect(one.ticket(null)).rejects.toThrow('switched off');
    expect(one.togetherAccess).toBe('never');
  });

  it('asks again by itself, with growing pauses', async () => {
    const one = account();
    await one.load();
    await vi.advanceTimersByTimeAsync(2000);
    await vi.advanceTimersByTimeAsync(3000);
    expect(server.asked).toEqual(['/config', '/config']);
    server.up = true;
    await vi.advanceTimersByTimeAsync(1000);
    expect(one.profile?.together).toBe('never');
    await vi.advanceTimersByTimeAsync(600_000);
    expect(server.asked).toEqual(['/config', '/config', '/config', '/me']);
  });

  it('asks again when the connection is back', async () => {
    let online = (): void => {};
    vi.stubGlobal('addEventListener', (_name: string, listener: () => void) => (online = listener));
    const one = account();
    await one.load();
    server.up = true;
    online();
    await vi.advanceTimersByTimeAsync(0);
    expect(one.profile?.id).toBe('one');
  });
});

it('guests may join once the server has said that nobody is signed in', async () => {
  const one = account();
  await one.load();
  expect(await one.ticket(null)).toBeNull();
});

it('a family member who is not chosen does not join as a guest', async () => {
  server.account = family(profile(), profile({ id: 'two' }));
  const one = account();
  await one.load();
  await expect(one.ticket(null)).rejects.toThrow('choose who is playing');
});

describe('what the account allows', () => {
  const signedIn = async (...profiles: Parameters<typeof family>): Promise<Account> => {
    server.account = family(...profiles);
    const one = account();
    await one.load();
    return one;
  };

  it.each([
    ['ask', {}, 'pin'],
    ['always', { together: 'always' as const }, 'yes'],
    ['never', { together: 'never' as const }, 'never'],
    ['no time left', { together: 'always' as const, secondsLeft: 0 }, 'time'],
  ])('for playing together: %s', async (_name, changes, access) => {
    expect((await signedIn(profile(changes))).togetherAccess).toBe(access);
  });

  it('asks who plays if there are several, and remembers the answer in this tab', async () => {
    const one = await signedIn(profile(), profile({ id: 'two' }));
    expect([one.profile, one.togetherAccess, one.soloProblem]).toEqual([null, 'choose', 'choose']);
    one.choose('two');
    expect(one.profile?.id).toBe('two');
    expect(one.soloProblem).toBeNull();
  });

  it('forgets the player when the session has ended', async () => {
    const one = await signedIn(profile());
    server.answers['/profile/change'] = () => [401, { error: 'Please sign in again.' }];
    await expect(one.act('/profile/change', { profile: 'one', name: [0, 0], look: profile().look })).rejects.toThrow();
    expect([one.info, one.profile]).toEqual([null, null]);
  });
});

describe('the playing time', () => {
  it('is announced, runs out, and then no match begins', async () => {
    server.account = family(profile({ secondsLeft: 301 }));
    const news: string[] = [];
    const one = new Account(new Settings(), (message) => news.push(message), () => {});
    await one.load();
    expect(one.soloProblem).toBeNull();
    one.play(2);
    one.play(2);
    expect(news).toEqual(['You can play 5 more minutes today.']);
    one.play(300);
    expect(news[1]).toContain('playing time is over');
    expect(one.soloProblem).toBe('time');
  });
});

describe('matches alone', () => {
  const stats = { soaks: 1, targets: 0, tiles: 0, won: false };
  let one: Account;
  const news: string[] = [];
  const stopped: string[] = [];

  beforeEach(async () => {
    news.length = stopped.length = 0;
    server.account = family(profile());
    server.answers['/solo/start'] = () => [200, { match: 'm', secondsLeft: null }];
    server.answers['/solo/beat'] = () => [200, { secondsLeft: null }];
    one = new Account(new Settings(), (message) => news.push(message), (message) => stopped.push(message));
    await one.load();
    server.asked.length = 0;
  });

  it('are reported in order, also when paused and resumed', async () => {
    server.answers['/solo/finish'] = () => [200, { reward: { before: profile().progress, after: { ...profile().progress, xp: 9 } }, secondsLeft: null }];
    one.startSolo();
    one.pauseSolo();
    one.resumeSolo();
    one.play(31);
    expect((await one.finishSolo(stats))?.after.xp).toBe(9);
    expect(server.asked).toEqual(['/solo/start', '/solo/beat', '/solo/beat', '/solo/beat', '/solo/finish']);
    expect(one.progress.xp).toBe(9);
  });

  it('stop if the server does not allow them', async () => {
    server.answers['/solo/start'] = () => [403, { error: 'That was all the playing time for today. See you tomorrow!' }];
    one.startSolo();
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).toHaveLength(1);
  });

  it('that no longer count say so, and a lost session signs out', async () => {
    server.answers['/solo/beat'] = () => [401, { error: 'Please sign in again.' }];
    one.startSolo();
    one.pauseSolo();
    await vi.advanceTimersByTimeAsync(0);
    expect(news).toEqual(['This match does not count, because the server does not answer.']);
    expect(one.info).toBeNull();
  });
});
