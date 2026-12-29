import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { api, beginWith, closeWindows, PIN, shoot, signUp, watchProblems } from './helpers';

const windows: BrowserContext[] = [];

test.afterEach(() => closeWindows(windows));

/** Everybody gets a browser of their own, with their own account and settings. */
async function open(browser: Browser, query = '', askForPin = false, anonymous = false): Promise<{ page: Page; problems: string[] }> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  windows.push(context);
  const profile = anonymous ? null : (await signUp(context, windows.length)).profiles[0]!.id;
  if (profile && !askForPin) await api(context, '/profile/limits', { profile, together: 'always', dailyMinutes: null, pin: PIN });
  const page = await context.newPage();
  // Low graphics, because several pages share this computer.
  await beginWith(page, { quality: 'low' });
  const problems = watchProblems(page);
  await page.goto(`/?${query}`);
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  return { page, problems };
}

const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const choose = (page: Page, name: string) =>
  page.locator('[data-screen=room] .chooser-card', { hasText: name }).click();

async function openRoom(page: Page): Promise<string> {
  await click(page, 'Play together');
  await click(page, 'New room');
  await expect(page.locator('.room-code')).toHaveText(/^[A-Z]{6}$/);
  return (await page.locator('.room-code').textContent())!;
}

async function joinRoom(page: Page, code: string): Promise<void> {
  await click(page, 'Play together');
  await page.getByLabel('Code of the room').fill(code.toLowerCase());
  await click(page, 'Join');
}

const net = (page: Page) =>
  page.evaluate(() => {
    // Missing while the page is loading.
    const world = window.__game?.netWorld;
    if (!world) return null;
    const { x, z } = world.player.movement.position;
    return {
      phase: world.match.phase,
      x,
      z,
      you: world.you.id,
      others: world.characters.map(({ competitor, position, isAway }) => ({
        id: competitor.id,
        x: position.x,
        z: position.z,
        isAway,
      })),
      correction: world.corrections.largest,
      points: world.you.points,
    };
  });

/** Clicks into the match if the browser asks for it. */
async function enter(page: Page): Promise<void> {
  await expect.poll(async () => (await net(page))?.phase ?? 'none', { timeout: 30_000 }).not.toBe('none');
  const button = page.getByRole('button', { name: 'Join in', exact: true });
  await page.waitForTimeout(500);
  if (await button.isVisible()) await button.click();
  await expect(page.locator('.crosshair')).toBeVisible();
}

for (const map of ['Water Park', 'Toy Store', 'Space Station']) {
  test(`two people play in the ${map}`, async ({ browser }) => {
    test.slow();
    const [anna, ben] = [await open(browser), await open(browser)];
    await joinRoom(ben.page, await openRoom(anna.page));
    await expect(anna.page.locator('.room-members li')).toHaveCount(2);
    await choose(anna.page, map);
    await choose(anna.page, 'Golden Duck');
    await expect(ben.page.getByText(`Golden Duck in the ${map}`)).toBeVisible();
    await click(anna.page, 'Start');
    for (const { page } of [anna, ben]) await enter(page);
    for (const { page } of [anna, ben]) {
      await expect.poll(async () => (await net(page))?.phase, { timeout: 30_000 }).toBe('running');
      expect(await page.evaluate(() => window.__game!.current.map.name)).toBe(map);
    }
    const start = (await net(anna.page))!;
    await anna.page.keyboard.down('KeyW');
    await expect
      .poll(async () => {
        const now = (await net(anna.page))!;
        return Math.hypot(now.x - start.x, now.z - start.z);
      }, { timeout: 20_000 })
      .toBeGreaterThan(1.5);
    await anna.page.keyboard.up('KeyW');
    await expect
      .poll(async () => {
        const [a, b] = [(await net(anna.page))!, (await net(ben.page))!];
        const seen = b.others.find(({ id }) => id === a.you)!;
        return Math.hypot(seen.x - a.x, seen.z - a.z);
      }, { timeout: 20_000 })
      .toBeLessThan(0.3);
    expect([...anna.problems, ...ben.problems]).toEqual([]);
  });
}

test('two people meet in a room and play', async ({ browser }) => {
  test.slow();
  const anna = await open(browser);
  const ben = await open(browser, 'lag=60');
  const code = await openRoom(anna.page);
  await joinRoom(ben.page, code);
  for (const { page } of [anna, ben]) await expect(page.locator('.room-members li')).toHaveCount(2);
  // Only the host has the choices.
  await expect(anna.page.getByRole('button', { name: 'Start', exact: true })).toBeVisible();
  await expect(ben.page.getByRole('button', { name: 'Start', exact: true })).toBeHidden();
  await expect(ben.page.getByText('The host starts the match.')).toBeVisible();
  await choose(anna.page, 'Backyard');
  await choose(anna.page, 'Team Splash');
  await expect(ben.page.getByText('Team Splash in the Backyard')).toBeVisible();
  await shoot(anna.page, 'room-host');
  // The largest panel also fits into a small window.
  await anna.page.setViewportSize({ width: 1024, height: 768 });
  await anna.page.waitForTimeout(300);
  const panel = anna.page.locator('[data-screen=room]');
  expect(await panel.evaluate((node) => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(1);
  await anna.page.setViewportSize({ width: 1280, height: 720 });
  await shoot(ben.page, 'room-guest');
  // Teams are told by a symbol and by words, not only by colour.
  const mine = ben.page.locator('.room-members li.standing-yours');
  const ownRow = (await mine.textContent())!;
  expect(ownRow).toMatch(/^[●▲].*, (Blue|Orange) Team$/);
  await click(ben.page, 'Change team');
  await expect(mine).not.toHaveText(ownRow);
  await click(ben.page, 'Change team');
  await expect(mine).toHaveText(ownRow);
  await expect(ben.page.getByRole('button', { name: /^Hide \w/ })).toHaveCount(1);

  await click(anna.page, 'Start');
  await enter(anna.page);
  await enter(ben.page);
  await expect(anna.page.locator('.standings .standing')).toHaveCount(2);
  for (const { page } of [anna, ben]) {
    await expect.poll(async () => (await net(page))?.phase, { timeout: 30_000 }).toBe('running');
  }

  // Anna walks; Ben sees it.
  const start = (await net(anna.page))!;
  await anna.page.keyboard.down('KeyW');
  await expect
    .poll(async () => {
      const now = (await net(anna.page))!;
      return Math.hypot(now.x - start.x, now.z - start.z);
    }, { timeout: 20_000 })
    .toBeGreaterThan(1.5);
  await anna.page.keyboard.up('KeyW');
  await expect
    .poll(async () => {
      const [a, b] = [(await net(anna.page))!, (await net(ben.page))!];
      const seen = b.others.find(({ id }) => id === a.you)!;
      return Math.hypot(seen.x - a.x, seen.z - a.z);
    }, { timeout: 20_000 })
    .toBeLessThan(0.3);

  // Esc opens the menu, but the match goes on.
  await ben.page.evaluate(() => document.exitPointerLock());
  await expect(ben.page.getByText('The match goes on without you.')).toBeVisible();
  const time = () => ben.page.evaluate(() => window.__game!.world.match.secondsLeft);
  const before = await time();
  await expect.poll(time).toBeLessThan(before);
  await click(ben.page, 'Keep playing');
  await expect(ben.page.locator('.crosshair')).toBeVisible();

  // Ben leaves; Anna plays on.
  await ben.page.evaluate(() => document.exitPointerLock());
  await click(ben.page, 'Leave the room');
  await expect(ben.page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await expect
    .poll(async () => (await net(anna.page))!.others.some(({ id }) => id.startsWith('p')))
    .toBe(false);
  expect(anna.problems).toEqual([]);
  expect(ben.problems).toEqual([]);
});

test('players see each other in the match', async ({ browser }) => {
  test.slow();
  const anna = await open(browser);
  const ben = await open(browser);
  // Ben is a dinosaur.
  await click(ben.page, 'Character');
  await ben.page.locator('[data-screen=character] .chooser-card', { hasText: 'Dinosaur' }).click();
  await ben.page.locator('[data-screen=character] [title=Green]').click();
  await click(ben.page, 'Done');
  await expect(ben.page.getByRole('button', { name: 'Practice' })).toBeEnabled();
  const code = await openRoom(anna.page);
  await joinRoom(ben.page, code);
  await expect(anna.page.locator('.room-members li')).toHaveCount(2);
  await choose(anna.page, 'Hard');
  await expect(ben.page.locator('p', { hasText: 'Usual bots (Hard), Everything' })).toBeVisible();
  const pick = (name: string) => anna.page.locator('[data-screen=room] .match-options').getByRole('radio', { name, exact: true }).click();
  await click(anna.page, 'Bots and weapons: Usual bots, Everything');
  await pick('0');
  await expect(ben.page.locator('p', { hasText: 'No bots, Everything' })).toBeVisible();
  await pick('Only water');
  await expect(ben.page.locator('p', { hasText: 'No bots, Only water' })).toBeVisible();
  await shoot(anna.page, 'room-options');
  await click(anna.page, 'Done');
  await click(anna.page, 'Start');
  await enter(anna.page);
  await enter(ben.page);
  for (const { page } of [anna, ben]) await expect(page.locator('.weapon-slot:visible')).toHaveCount(2);
  await expect.poll(async () => (await net(anna.page))?.phase, { timeout: 30_000 }).toBe('running');

  // Ben goes to Anna, on the paths that bots use. Players cannot be teleported here: the server would not allow it.
  await ben.page.evaluate(async () => {
    const [navigation, maps] = ['/src/bots/NavGraph.ts', '/src/maps/maps/playground.ts'];
    const { NavGraph } = (await import(/* @vite-ignore */ navigation)) as typeof import('../src/bots/NavGraph');
    const { PLAYGROUND } = (await import(/* @vite-ignore */ maps)) as typeof import('../src/maps/maps/playground');
    const world = window.__game!.netWorld!;
    const { physics } = world as unknown as { physics: ConstructorParameters<typeof NavGraph>[1] };
    const points = [
      ...PLAYGROUND.spawns.map(({ position: [x, , z] }) => ({ x, y: 0, z })),
      ...PLAYGROUND.waypoints.map(([x, y, z]) => ({ x, y, z })),
    ];
    const nav = new NavGraph(points, physics);
    let next = -1;
    (window as unknown as { goTo(x: number, z: number): number }).goTo = (x, z) => {
      const { player } = world;
      const { position } = player.movement;
      const distance = Math.hypot(position.x - x, position.z - z);
      const target = nav.nearest({ x, y: 0, z });
      if (next < 0) next = nav.nearest(position);
      const at = nav.points[next]!;
      if (Math.hypot(at.x - position.x, at.z - position.z) < 1 && next !== target) next = nav.next(next, target);
      const goal = distance < 7 ? { x, z } : nav.points[next]!;
      player.camera.set((Math.atan2(position.x - goal.x, position.z - goal.z) * 180) / Math.PI, -4);
      return distance;
    };
  });
  const walk = async (): Promise<number> => {
    const [a, b] = [(await net(anna.page))!, (await net(ben.page))!];
    await anna.page.evaluate(
      ([x, z]) => {
        const { player } = window.__game!.world;
        const { position } = player.movement;
        player.camera.set((Math.atan2(position.x - x, position.z - z) * 180) / Math.PI, -6);
      },
      [b.x, b.z] as const,
    );
    return ben.page.evaluate(
      ([x, z]) => (window as unknown as { goTo(x: number, z: number): number }).goTo(x, z),
      [a.x, a.z] as const,
    );
  };
  await ben.page.keyboard.down('KeyW');
  await expect.poll(walk, { timeout: 90_000, intervals: [60] }).toBeLessThan(4.5);
  await ben.page.keyboard.up('KeyW');
  await walk();
  await ben.page.waitForTimeout(600);
  await walk();
  await shoot(anna.page, 'together');

  await ben.page.mouse.down();
  await expect
    .poll(
      async () => {
        await walk();
        return (await net(ben.page))!.points;
      },
      { timeout: 60_000, intervals: [100] },
    )
    .toBeGreaterThanOrEqual(1);
  await ben.page.mouse.up();
  await expect(ben.page.getByText(/^You soaked /)).toBeVisible();
  await expect(anna.page.locator('.standings .standing').first().locator('.standing-points')).toHaveText('1');
  expect(anna.problems).toEqual([]);
  expect(ben.problems).toEqual([]);
});

test('the way back after loading the page again, and a broken connection', async ({ browser }) => {
  test.slow();
  const anna = await open(browser);
  const ben = await open(browser);
  const code = await openRoom(anna.page);
  await joinRoom(ben.page, code);
  await expect(anna.page.locator('.room-members li')).toHaveCount(2);
  await click(anna.page, 'Start');
  await enter(ben.page);
  await expect.poll(async () => (await net(ben.page))?.phase, { timeout: 30_000 }).toBe('running');
  const { you } = (await net(ben.page))!;

  await ben.page.reload();
  await enter(ben.page);
  expect((await net(ben.page))!.you).toBe(you);
  await expect(anna.page.locator('.standings .standing')).toHaveCount(4);

  // Cuts the line below the game.
  await ben.page.evaluate(() => {
    const online = (window.__game as unknown as { online: { client: { room: { connection: { transport: { ws: WebSocket } } } } } }).online;
    online.client.room.connection.transport.ws.close();
  });
  // News keeps coming in, and nobody has become somebody else.
  const time = () => ben.page.evaluate(() => window.__game!.world.match.secondsLeft);
  const cut = await time();
  await expect.poll(time, { timeout: 30_000 }).toBeLessThan(cut - 4);
  expect((await net(ben.page))!.you).toBe(you);
  await expect(ben.page.locator('.connection')).toBeHidden();
  await expect(anna.page.locator('.standings .standing')).toHaveCount(4);
  expect(anna.problems).toEqual([]);
});

test('wrong codes, removed players and a missing server are explained', async ({ browser }) => {
  test.slow();
  const anna = await open(browser);
  const ben = await open(browser, '', true);
  const pin = ben.page.getByLabel('A parent types the PIN:');
  await click(ben.page, 'Play together');
  await ben.page.getByLabel('Code of the room').fill('XXXXXX');
  await pin.fill('1111');
  await click(ben.page, 'Join');
  await expect(ben.page.getByText('This PIN is wrong.')).toBeVisible();
  await pin.fill(PIN);
  await click(ben.page, 'Join');
  await expect(ben.page.getByText('There is no room with this code.')).toBeVisible();
  // It must not stay there for the next time.
  await expect(pin).toHaveValue('');
  await shoot(ben.page, 'together-menu');
  const code = await openRoom(anna.page);
  await ben.page.getByLabel('Code of the room').fill(code);
  await pin.fill(PIN);
  await click(ben.page, 'Join');
  await expect(anna.page.locator('.room-members li')).toHaveCount(2);

  // Looking after the room.
  const [seenByAnna, seenByBen] = [anna.page.locator('.room-members li'), ben.page.locator('.room-members li')];
  await seenByBen.nth(0).getByRole('button', { name: 'Hide' }).click();
  await expect(seenByBen.nth(0)).toContainText('Player 1');
  await seenByBen.nth(0).getByRole('button', { name: 'Show' }).click();
  await expect(seenByBen.nth(0)).toContainText('Happy');
  const carl = await open(browser);
  await joinRoom(carl.page, code);
  await carl.page.locator('.room-members li').nth(1).getByRole('button', { name: 'Ask to remove' }).click();
  await expect(seenByAnna.nth(1)).toContainText('1 person asks to remove');
  await expect(seenByBen).toHaveCount(3);
  await expect(seenByBen.nth(1)).not.toContainText('asks');
  await shoot(anna.page, 'room-asked');
  await seenByAnna.nth(1).getByRole('button', { name: /^Remove / }).click();
  await expect(ben.page.getByText('The host has removed you from the room.')).toBeVisible();
  await expect(seenByAnna).toHaveCount(2);
  await expect(anna.page.getByRole('button', { name: 'Lock the room' })).toBeVisible();
  await click(ben.page, 'Play together');
  await ben.page.getByLabel('Code of the room').fill(code);
  await pin.fill(PIN);
  await click(ben.page, 'Join');
  await expect(ben.page.getByText('The host has removed you from the room.')).toBeVisible();
  await expect(seenByAnna).toHaveCount(2);
  await click(carl.page, 'Leave the room');

  // Without the game server, playing alone still works.
  await carl.page.route('**/multiplayer/**', (route) => route.abort());
  await click(carl.page, 'Play together');
  await click(carl.page, 'New room');
  await expect(carl.page.getByText('The game server cannot be reached.')).toBeVisible();
  await carl.page.keyboard.press('Escape');
  await click(carl.page, 'Practice');
  await expect(carl.page.locator('.crosshair')).toBeVisible({ timeout: 15_000 });
});

test('two people without accounts meet in a room', async ({ browser }) => {
  const a = await open(browser, '', false, true);
  const b = await open(browser, '', false, true);
  const code = await openRoom(a.page);
  await joinRoom(b.page, code);
  for (const { page } of [a, b]) await expect(page.locator('.room-members li')).toHaveCount(2);
  expect([...a.problems, ...b.problems]).toEqual([]);
});

test('a match whose end was missed does not hold anybody', async ({ browser }) => {
  test.slow();
  const anna = await open(browser);
  await openRoom(anna.page);
  await click(anna.page, 'Start');
  await enter(anna.page);
  const state = () => anna.page.evaluate(() => (window.__game as unknown as { state: { phase: string } }).state.phase);
  await expect.poll(state).toBe('playing');

  // What the server sends to a player who comes back after the match has ended.
  await anna.page.evaluate(() => {
    const { events } = (window.__game as unknown as { online: { events: { onRoom(info: unknown): void } } }).online;
    const { info } = (window.__game as unknown as { menu: { online: { info: object } } }).menu.online;
    events.onRoom({ ...info, playing: false });
  });
  await expect(anna.page.locator('[data-screen=room]')).toBeVisible();

  // And to a late player whose map was still loading when the match ended.
  await anna.page.evaluate(() => {
    const { events } = (window.__game as unknown as { online: { events: { onMatch(info: unknown): void; onSnapshot(snapshot: unknown): void } } }).online;
    const { info } = window.__game!.netWorld as unknown as { info: { match: number } };
    const match = info.match + 100;
    events.onMatch({ ...info, match });
    events.onSnapshot({ match, tick: 1e9, phase: 'over', secondsLeft: 0, introLeft: 0, characters: [], events: [], own: null, tiles: [] });
  });
  await expect.poll(state, { timeout: 30_000 }).toBe('results');
  await anna.page.waitForTimeout(1000);
  expect(await state()).toBe('results');
  expect(anna.problems).toEqual([]);
});

test('pressing "Join" twice enters the room once', async ({ browser }) => {
  const a = await open(browser, '', false, true);
  const b = await open(browser, '', false, true);
  const code = await openRoom(a.page);
  await click(b.page, 'Play together');
  await b.page.getByLabel('Code of the room').fill(code);
  await b.page.getByRole('button', { name: 'Join', exact: true }).dblclick();
  await expect(b.page.locator('.room-code')).toHaveText(code);
  await a.page.waitForTimeout(1000);
  await expect(a.page.locator('.room-members li')).toHaveCount(2);
});
