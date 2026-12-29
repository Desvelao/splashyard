import { expect, test } from '@playwright/test';
import { matchPhase, placePlayer, shoot, skipToEnd, startGame, watchProblems, type View } from './helpers';
import { APP_NAME } from '../src/app';

test('map and game are chosen on the start screen, and can be changed again', async ({ page }) => {
  const problems = watchProblems(page);
  const files: string[] = [];
  page.on('request', (request) => files.push(new URL(request.url()).pathname));
  const current = () =>
    page.evaluate(() => {
      const { current, localWorld: world } = window.__game!;
      return { mode: current.mode.id, targets: world.targets.targets.length, zones: world.territory?.zones[0]?.name };
    });
  const choose = (name: string) => page.locator('[data-screen=play] .chooser-card', { hasText: name }).click();

  await page.goto('/');
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  expect(await current()).toEqual({ mode: 'splash-battle', targets: 0, zones: undefined });
  await page.waitForTimeout(500);
  await shoot(page, 'menu');
  expect(files.some((file) => file.includes('backyard')), 'maps are loaded only when chosen').toBe(false);

  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await choose('Backyard');
  await choose('Territory Control');
  await expect.poll(async () => (await current()).zones).toBe('Patio');
  expect(files.some((file) => file.includes('backyard'))).toBe(true);
  await expect(page.locator('[data-screen=play] .chooser-description', { hasText: 'Paint the five areas' })).toBeVisible();
  await page.waitForTimeout(300);
  await shoot(page, 'menu-backyard');

  // Back and forth, to be sure that nothing of the old map is missed or left over.
  for (const name of ['Playground', 'Backyard', 'Playground', 'Candy World', 'Water Park', 'Toy Store', 'Pirate Island', 'Toy Castle', 'Space Station', 'Practice', 'Team Splash', 'Backyard']) {
    await choose(name);
    await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeEnabled();
  }
  expect((await current()).mode).toBe('team-splash');
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('.big-count')).toHaveText('3');
  await shoot(page, 'countdown');
  await expect.poll(() => matchPhase(page), { timeout: 30_000 }).toBe('running');

  await page.evaluate(() => document.exitPointerLock());
  await page.getByRole('button', { name: 'Main menu' }).click();
  await expect(page.getByRole('heading', { name: APP_NAME })).toBeVisible();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await choose('Practice');
  await expect.poll(async () => (await current()).targets).toBeGreaterThan(5);
  expect(problems).toEqual([]);
});

test('a map that arrives late does not change the light of the one shown', async ({ page }) => {
  const problems = watchProblems(page);
  let arrive = (): void => {};
  const held = new Promise<void>((resolve) => (arrive = resolve));
  await page.route(/spaceStation/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/');
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const card = (name: string) => page.locator('[data-screen=play] .chooser-card:visible', { hasText: name });
  // Typed loosely: the scene is private.
  const fog = () => page.evaluate(() => (window.__game as unknown as { app: { scene: { fog: { color: { toString(): string } } } } }).app.scene.fog.color.toString());
  await card('Space Station').click();
  await card('Backyard').click();
  await expect.poll(() => page.evaluate(() => window.__game!.current.map.id)).toBe('backyard');
  const shown = await fog();
  const late = page.waitForResponse(/spaceStation/);
  arrive();
  await late;
  await page.waitForTimeout(1500);
  expect(await fog()).toBe(shown);
  expect(await page.evaluate(() => window.__game!.current.map.id)).toBe('backyard');
  expect(problems).toEqual([]);
});

for (const style of ['cel', 'toy']) {
  test(`the backyard looks right (${style})`, async ({ page }) => {
    const problems = watchProblems(page);
    await startGame(page, `map=backyard&mode=practice&bots=0&style=${style}`);
    const views: Record<string, View> = {
      spawn: [1, 0.05, 14.5, 0, 0],
      treehouse: [-4, 0.05, 1.5, 32, 12],
      deck: [-7, 3.05, -6.2, -120, -14],
      pool: [2, 0.05, 6.5, -52, -14],
      shed: [7, 0.05, -4.6, -38, 0],
      patio: [-5, 0.05, 14, 48, -4],
      wading: [5, -0.95, 2, -70, 0],
    };
    for (const [name, view] of Object.entries(views)) {
      if (style === 'toy' && name !== 'spawn' && name !== 'pool') continue;
      await placePlayer(page, view);
      await page.waitForTimeout(350);
      await shoot(page, `backyard-${name}${style === 'toy' ? '-toy' : ''}`);
    }
    expect(problems).toEqual([]);
  });
}

for (const style of ['cel', 'toy']) {
  test(`Candy World looks right (${style})`, async ({ page }) => {
    const problems = watchProblems(page);
    await startGame(page, `map=candy-world&mode=practice&bots=0&style=${style}`);
    const views: Record<string, View> = {
      spawn: [0, 0.05, 15.8, 0, 0],
      river: [-3.2, 0.05, 6.6, 50, -12],
      cake: [3.5, 0.05, 5, -128, 4],
      top: [10.6, 2.65, 11, 45, -14],
      house: [-4.5, 0.05, -5.2, 46, 4],
      inside: [-10, 0.05, -11.8, 180, 0],
      wading: [-4.5, -0.95, 2.6, 75, 4],
    };
    for (const [name, view] of Object.entries(views)) {
      if (style === 'toy' && name !== 'spawn' && name !== 'cake') continue;
      await placePlayer(page, view);
      await page.waitForTimeout(350);
      await shoot(page, `candy-${name}${style === 'toy' ? '-toy' : ''}`);
    }
    expect(problems).toEqual([]);
  });
}

const NEW_MAPS: ReadonlyArray<{ id: string; name: string; toy: readonly string[]; views: Record<string, View> }> = [
  {
    id: 'water-park',
    name: 'Water Park',
    toy: ['spawn', 'fountain'],
    views: {
      spawn: [0, 0.05, 16, 0, 0],
      pool: [-3, 0.05, 6, 50, -12],
      tower: [-15.5, 0.05, 8, -110, 10],
      deck: [-10, 3.05, 11, -25, -14],
      fountain: [5.5, 0.05, 8, -125, 4],
      bridge: [0, 0.13, 5.5, 0, -10],
      huts: [12, 0.05, 6, -115, 0],
      wading: [-5, -0.95, 2.6, 75, 4],
    },
  },
  {
    id: 'toy-store',
    name: 'Toy Store',
    toy: ['spawn', 'aisle'],
    views: {
      spawn: [0, 0.05, 16.5, 0, 0],
      train: [-1, 0.05, 8.8, -40, -4],
      aisle: [-12.5, 0.05, 11, 0, 0],
      blocks: [8, 0.05, 15, -50, 8],
      top: [13, 3.05, 8.6, 60, -16],
      teddy: [-12, 0.05, 11.5, 137, 2],
      checkout: [-1, 0.05, 9, 135, -4],
      middle: [-5, 0.05, 0.5, -90, 0],
    },
  },
  {
    id: 'pirate-island',
    name: 'Pirate Island',
    toy: ['spawn', 'lagoon'],
    views: {
      spawn: [-2.4, 0.05, 28.6, 0, 0],
      ship: [9, 0.05, 23, 140, 8],
      deck: [-2, 2.05, 32.6, -20, -6],
      hill: [9, 0.05, 11.5, 40, 6],
      cave: [0.9, 0.05, 5.6, 8, 0],
      lookout: [-3, 3.05, 3.8, -120, -12],
      lagoon: [10, 0.05, 17, -60, -8],
      village: [11, 0.05, 27, -80, 2],
      grove: [-9, 0.05, 18, 70, 2],
      treasure: [-28.5, 0.05, 25, 140, -8],
    },
  },
  {
    id: 'toy-castle',
    name: 'Toy Castle',
    toy: ['spawn', 'market'],
    views: {
      spawn: [-3.6, 0.05, 30.6, 0, 0],
      castle: [8, 0.05, 11.5, 150, 6],
      wall: [-6, 3.05, 22.2, -20, -8],
      yard: [9, 0.05, 27, 100, 4],
      market: [1, 0.05, 12, 0, 0],
      village: [14, 0.05, 1, -120, 2],
      street: [22, 0.05, 16.6, -110, 2],
      garden: [-11, 0.05, 4, 110, 0],
      orchard: [-16, 0.05, 30, 80, 2],
    },
  },
  {
    id: 'space-station',
    name: 'Space Station',
    toy: ['spawn', 'rocket'],
    views: {
      spawn: [-3.6, 0.05, 30, 0, 4],
      rocket: [-2, 0.05, 14.4, -8, 10],
      hangar: [8, 0.05, 21, 150, 2],
      roof: [5, 3.05, 34.4, 20, -4],
      greenhouse: [11.6, 0.05, 1, -115, 2],
      tunnel: [20.4, 0.05, 23.4, 4, 0],
      craters: [-12.6, 0.05, 1.6, 115, 0],
      lookout: [-29.8, 3.05, 14, -75, -8],
      rovers: [16.6, 0.05, 27.4, -100, 2],
    },
  },
];

for (const { id, name: map, toy, views } of NEW_MAPS) {
  for (const style of ['cel', 'toy']) {
    test(`${map} looks right (${style})`, async ({ page }) => {
      const problems = watchProblems(page);
      await page.goto(`/?map=${id}&style=${style}`);
      await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
      await page.getByRole('button', { name: 'Play', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeEnabled();
      await page.waitForTimeout(1500);
      await shoot(page, `${id}-menu${style === 'toy' ? '-toy' : ''}`);
      await startGame(page, `map=${id}&mode=practice&bots=0&style=${style}`);
      for (const [name, view] of Object.entries(views)) {
        if (style === 'toy' && !toy.includes(name)) continue;
        await placePlayer(page, view);
        await page.waitForTimeout(350);
        await shoot(page, `${id}-${name}${style === 'toy' ? '-toy' : ''}`);
      }
      expect(problems).toEqual([]);
    });
  }
}

for (const { id, name } of NEW_MAPS) {
  test(`a match with bots in the ${name} runs to its end`, async ({ page }) => {
    const problems = watchProblems(page);
    await startGame(page, `map=${id}&mode=capture-the-flag`);
    await expect.poll(() => matchPhase(page), { timeout: 60_000 }).toBe('running');
    await page.waitForTimeout(3000);
    await shoot(page, `${id}-match`);
    await skipToEnd(page);
    await expect(page.getByRole('button', { name: 'Play again' })).toBeVisible({ timeout: 90_000 });
    expect(problems).toEqual([]);
  });
}

for (const size of [{ width: 1280, height: 720 }, { width: 844, height: 390 }]) {
  test(`flags and the golden duck are shown (${size.width} wide)`, async ({ browser }) => {
    test.slow();
    const isPhone = size.height < 500;
    const context = await browser.newContext({ viewport: size, hasTouch: isPhone, isMobile: isPhone });
    const page = await context.newPage();
    const problems = watchProblems(page);
    const name = isPhone ? 'phone' : 'window';
    const items = () => page.locator('.item-bar .item').allInnerTexts();
    const begin = async (query: string) => {
      if (isPhone) {
        await page.goto(`/?${query}`);
        await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
        for (const button of ['Play', 'Start']) await page.getByRole('button', { name: button, exact: true }).tap();
        await expect(page.locator('.touch')).toBeVisible();
      } else await startGame(page, query);
      await expect.poll(() => matchPhase(page), { timeout: 60_000 }).toBe('running');
    };
    const fits = async () => {
      const parts = [
        '.standings', '.top-bar', '.item-bar', '.tank-panel', '.weapon-bar', '.crosshair', '.objective',
        ...(isPhone ? ['.touch-fire', '.touch-jump', '.touch-reload', '.touch-pause'] : []),
      ];
      const boxes = await Promise.all(parts.map(async (part) => ({ part, box: (await page.locator(part).boundingBox())! })));
      for (const { part, box: a } of boxes) {
        expect(a.x >= 0 && a.y >= 0 && a.x + a.width <= size.width && a.y + a.height <= size.height, `${part} is inside`).toBe(true);
        for (const { part: other, box: b } of boxes) {
          const apart = part === other || a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
          expect(apart, `${part} and ${other} overlap`).toBe(true);
        }
      }
    };

    await begin('map=playground&mode=golden-duck&bots=0');
    await placePlayer(page, [9, 0.05, 5, 0, -6]);
    await expect(page.locator('.objective-distance')).toHaveText('5 m');
    expect((await items()).join()).toContain('Waiting');
    await fits();
    await page.waitForTimeout(400);
    await shoot(page, `golden-duck-${name}`);
    await placePlayer(page, [9, 0.05, 0.5, 0, 0]);
    await expect(page.getByText('You have the Golden Duck! Keep it!')).toBeVisible();
    await expect(page.locator('.item-state')).toHaveText('You');
    await expect(page.locator('.objective')).toBeHidden();
    await expect.poll(async () => Number(await page.locator('.score-value').textContent()), { timeout: 30_000 }).toBeGreaterThan(1);

    await begin('map=candy-world&mode=capture-the-flag&bots=5');
    await placePlayer(page, [-3, 0.05, -11.5, 0, -4]);
    await fits();
    await page.waitForTimeout(400);
    await shoot(page, `flag-${name}`);
    await placePlayer(page, [-3, 0.05, -16.4, 180, 0]);
    await expect.poll(async () => (await items())[1]).toContain('You');
    // A bot with the other flag.
    await page.evaluate(() => {
      const { items, bots } = window.__game!.localWorld;
      const bot = bots.bots.find(({ competitor }) => competitor.team!.id === 'orange')!;
      items!.take(items!.items[0]!, bot.competitor.id);
      // The others would stand in the picture.
      for (const { movement } of bots.bots) movement.teleport({ x: 15, y: 0.05, z: -1.5 });
      bot.movement.teleport({ x: -2, y: 0.05, z: -12 });
    });
    await page.waitForTimeout(300);
    await shoot(page, `flag-carried-${name}`);
    await placePlayer(page, [3, 0.05, 16.4, 0, 0]);
    await expect(page.locator('.score-value')).toHaveText('1', { timeout: 30_000 });
    expect(problems).toEqual([]);
    await context.close();
  });
}

test('Balloon Hunt has targets, and shows points only for your own hits', async ({ page }) => {
  const problems = watchProblems(page);
  await startGame(page, 'map=candy-world&mode=balloon-hunt&bots=3');
  await expect.poll(() => matchPhase(page), { timeout: 60_000 }).toBe('running');
  await placePlayer(page, [4, 0.05, 9.2, -65, -4]);
  await page.waitForTimeout(400);
  await shoot(page, 'balloon-hunt');
  const takeDown = (isYou: boolean) =>
    page.evaluate((isYou) => {
      const { targets, you, bots } = window.__game!.localWorld;
      const target = targets.targets.find(({ isDown, placement }) => !isDown && !placement.motion)!;
      target.takeHit({ by: isYou ? you.id : bots.bots[0]!.competitor.id, power: 100 });
      return { points: you.points, popups: document.querySelectorAll('.points-popup').length };
    }, isYou);
  const { popups } = await takeDown(false);
  expect(popups).toBe(0);
  const own = await takeDown(true);
  expect(own.points).toBeGreaterThan(0);
  expect(own.popups).toBe(1);
  await expect(page.locator('.score-value')).toHaveText(String(own.points));
  expect(problems).toEqual([]);
});

for (const size of [{ width: 1280, height: 720 }, { width: 844, height: 390 }]) {
  test(`Last One Dry shows the rain, and ends for whoever is soaked (${size.width} wide)`, async ({ browser }) => {
    test.slow();
    const context = await browser.newContext({ viewport: size });
    const page = await context.newPage();
    const problems = watchProblems(page);
    const name = size.height < 500 ? 'phone' : 'window';
    await startGame(page, 'map=playground&mode=last-one-dry');
    await expect.poll(() => matchPhase(page), { timeout: 60_000 }).toBe('running');
    await expect(page.locator('.standing')).toHaveCount(8);
    await expect(page.locator('.item')).toHaveText(/Still dry:\s*8/);
    await expect(page.locator('.objective')).toBeHidden();
    // A small circle that stays, with the player outside.
    await page.evaluate(() => {
      const { ring, bots } = window.__game!.localWorld;
      ring!.update = () => {};
      Object.assign(ring!, { x: 9, z: -6, radius: 7 });
      bots.bots.forEach(({ movement }, i) => movement.teleport({ x: 7 + i * 0.7, y: 0.05, z: -5 }));
    });
    await placePlayer(page, [9, 0.05, 13, 0, 0]);
    await expect(page.getByText('Get out of the rain!')).toBeVisible();
    await expect(page.locator('.objective-distance')).toHaveText('12 m');
    // Until it rains visibly.
    await expect.poll(() => page.evaluate(() => window.__game!.localWorld.wetness.level), { timeout: 30_000 }).toBeGreaterThan(0.1);
    await shoot(page, `last-one-dry-${name}`);
    const boxes = await Promise.all(
      ['.standings', '.top-bar', '.item-bar', '.tank-panel', '.weapon-bar', '.objective'].map(async (part) => ({ part, box: (await page.locator(part).boundingBox())! })),
    );
    for (const { part, box: a } of boxes) {
      expect(a.x >= 0 && a.y >= 0 && a.x + a.width <= size.width && a.y + a.height <= size.height, `${part} is inside`).toBe(true);
      for (const { part: other, box: b } of boxes) {
        const apart = part === other || a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
        expect(apart, `${part} and ${other} overlap`).toBe(true);
      }
    }
    // The rest of the rain at once, because matches run in slow motion here.
    await page.evaluate(() => {
      const world = window.__game!.localWorld;
      delete (world.ring as { update?: unknown }).update;
      world.wetness.rain(1);
    });
    await expect(page.getByRole('button', { name: 'Play again' })).toBeVisible({ timeout: 90_000 });
    await expect(page.getByText(/^You came \d(nd|rd|th)!$/)).toBeVisible();
    await page.getByRole('button', { name: 'Play again' }).click();
    await expect.poll(() => matchPhase(page), { timeout: 60_000 }).toBe('running');
    await expect(page.locator('.item')).toHaveText(/Still dry:\s*8/);
    expect(problems).toEqual([]);
    await context.close();
  });
}

test('the playground has swings and a climbing frame', async ({ page }) => {
  const problems = watchProblems(page);
  await startGame(page, 'map=playground&mode=practice&bots=0');
  await placePlayer(page, [-11, 0.05, 0, 62, 2]);
  await page.waitForTimeout(350);
  await shoot(page, 'swings');
  await placePlayer(page, [11, 0.05, -1, -48, 6]);
  await page.waitForTimeout(350);
  await shoot(page, 'climbing-frame');
  expect(problems).toEqual([]);
});

test('Splash Battle ranks everyone and shows the winner', async ({ page }) => {
  const problems = watchProblems(page);
  await startGame(page, 'map=backyard&mode=splash-battle&minutes=0.5');
  await expect.poll(() => matchPhase(page), { timeout: 30_000 }).toBe('running');
  await expect(page.locator('.standings .standing')).toHaveCount(4);
  // Two soaks, without the search for an opponent.
  await page.evaluate(() => {
    const { bots } = window.__game!.localWorld;
    bots.bots[0]!.takeHit({ by: 'you', power: 100 });
    bots.bots[1]!.takeHit({ by: 'you', power: 100 });
  });
  await expect(page.locator('.score-value')).toHaveText('2');
  await expect(page.locator('.standings .standing-yours .standing-points')).toHaveText('2');
  await shoot(page, 'splash-battle');
  await skipToEnd(page);
  await expect(page.getByRole('button', { name: 'Play again' })).toBeVisible({ timeout: 90_000 });
  await expect(page.locator('.results-standings .standing')).toHaveCount(4);
  await shoot(page, 'results-splash-battle');
  expect(problems).toEqual([]);
});

test('Team Splash and Territory Control show both teams', async ({ page }) => {
  const problems = watchProblems(page);
  await startGame(page, 'map=playground&mode=team-splash');
  await expect(page.locator('.standings .standing')).toHaveCount(2);
  await expect.poll(() => matchPhase(page), { timeout: 30_000 }).toBe('running');
  await page.waitForTimeout(1500);
  await shoot(page, 'team-splash');

  await startGame(page, 'map=playground&mode=territory-control&minutes=0.7');
  await expect.poll(() => matchPhase(page), { timeout: 30_000 }).toBe('running');
  await expect(page.locator('.zone')).toHaveText(['Sandbox', 'Lawn', 'Slide', 'Tunnel', 'Crates']);
  await expect(page.locator('.tank-name')).toHaveText('Paint Blaster');

  await placePlayer(page, [10, 0.15, 11.4, 0, -28]);
  await page.mouse.down();
  for (const yaw of [-30, -10, 10, 30, 20, 0, -20]) {
    await placePlayer(page, [10, 0.15, 11.4, yaw, yaw % 20 === 0 ? -20 : -34]);
    await page.waitForTimeout(500);
  }
  await expect
    .poll(async () => {
      // Turns until the area belongs to the team.
      const yaw = Math.random() * 90 - 45;
      await placePlayer(page, [10, 0.15, 11.4, yaw, -18 - Math.random() * 25]);
      return page.locator('.zone').first().getAttribute('data-holder');
    }, { timeout: 30_000 })
    .toBe('blue');
  await page.mouse.up();
  await placePlayer(page, [10, 0.15, 14, 0, -14]);
  await page.waitForTimeout(250);
  await shoot(page, 'territory');
  await expect(page.locator('.standings .standing-yours .standing-points')).not.toHaveText('0');

  // The whole map after the bots have painted for a while.
  await placePlayer(page, [0, 2.45, 0.5, -60, -8]);
  await page.waitForTimeout(6000);
  await placePlayer(page, [-0.5, 2.45, -0.8, -20, -8]);
  await page.waitForTimeout(250);
  await shoot(page, 'territory-north');
  await skipToEnd(page);
  await expect(page.getByRole('button', { name: 'Play again' })).toBeVisible({ timeout: 90_000 });
  await expect(page.locator('[data-screen=results] h1')).toHaveText(/(Team wins|draw)!$/);
  await shoot(page, 'results-territory');
  expect(problems).toEqual([]);
});
