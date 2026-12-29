import { expect, test, type Page } from '@playwright/test';
import { beginWith, clickStart, placePlayer, savedSettings, shoot, startGame, watchProblems } from './helpers';

const COSTUMES = ['Astronaut', 'Pirate', 'Dinosaur', 'Robot', 'Superhero', 'Explorer', 'Cat'];

test('the character can be changed, and is remembered', async ({ page }) => {
  const problems = watchProblems(page);
  await page.goto('/');
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Character' }).click();
  const card = (name: string) => page.locator('[data-screen=character] .chooser-card', { hasText: name });
  for (const name of COSTUMES) {
    await card(name).click();
    await page.waitForTimeout(500);
    await shoot(page, `character-${name.toLowerCase()}`);
  }
  await page.locator('[data-screen=character] [title=Pink]').click();
  await card('Crown').click();
  await card('Wings').click();
  await page.waitForTimeout(400);
  await shoot(page, 'character-custom');
  await page.getByRole('button', { name: 'Done' }).click();

  await page.reload();
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Character' }).click();
  await expect(card('Cat').getByRole('radio')).toBeChecked();
  await expect(card('Crown').getByRole('radio')).toBeChecked();
  expect(await page.evaluate(() => window.__game!.localWorld.you.color)).toBe('pink');
  expect(problems).toEqual([]);
});

test('bots wear costumes', async ({ page }) => {
  const problems = watchProblems(page);
  await startGame(page, 'mode=practice&bots=5');
  await placePlayer(page, [0, 0.05, 14, 0, -4]);
  await page.evaluate(() => {
    const { bots } = window.__game!.localWorld;
    bots.bots.forEach((bot, i) => {
      bot.movement.teleport({ x: -2.8 + i * 1.4, y: 0.05, z: 10.3 });
      bot.yaw = 180 + (2 - i) * 12;
    });
  });
  await page.waitForTimeout(250);
  await shoot(page, 'bots');
  expect(problems).toEqual([]);
});

/** Shape of an element on the page. */
interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const boxes = (page: Page, selectors: string[]) =>
  page.evaluate((selectors): Record<string, Box> => {
    const found: Record<string, Box> = {};
    for (const selector of selectors) {
      const node = [...document.querySelectorAll(selector)].find((one) => one.getClientRects().length > 0);
      if (!node) continue;
      const { left, top, right, bottom } = node.getBoundingClientRect();
      found[selector] = { left, top, right, bottom };
    }
    return found;
  }, selectors);

const SIZES = [
  [1024, 768],
  [1280, 600],
  [1280, 720],
  [1366, 768],
  [1920, 1080],
  [2560, 1080],
  [2560, 1440],
] as const;

test('menus and HUD fit every desktop size', async ({ page }) => {
  test.slow();
  const problems = watchProblems(page);
  // Low graphics, so that large windows stay fast enough here.
  await beginWith(page, { quality: 'low' });
  await page.goto('/?mode=territory-control&map=playground');
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });

  const eachSize = async (name: string, check: (width: number, height: number, label: string) => Promise<void>) => {
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(350);
      await check(width, height, `${name} at ${width}x${height}`);
      if (width === 1024 || width === 2560) await shoot(page, `size-${name}-${width}x${height}`);
    }
  };

  const fits = async (screen: string, name = screen) => {
    await eachSize(name, async (width, height, label) => {
      const selector = `[data-screen=${screen}]`;
      const { left, top, right, bottom } = (await boxes(page, [selector]))[selector]!;
      expect(left, label).toBeGreaterThanOrEqual(0);
      expect(top, label).toBeGreaterThanOrEqual(0);
      expect(right, label).toBeLessThanOrEqual(width);
      expect(bottom, label).toBeLessThanOrEqual(height);
      const hidden = await page
        .locator(selector)
        .evaluate((node) => Math.max(node.scrollHeight - node.clientHeight, node.scrollWidth - node.clientWidth));
      expect(hidden, `${label} needs scrolling`).toBeLessThanOrEqual(1);
    });
  };

  const screens = { home: null, account: 'Sign in', play: 'Play', together: 'Play together', character: 'Character', weapons: 'Weapons', settings: 'Settings', help: 'Help' };
  for (const [screen, link] of Object.entries(screens)) {
    if (link) await page.getByRole('button', { name: link, exact: true }).click();
    await fits(screen);
    if (link) await page.keyboard.press('Escape');
  }
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Keys and buttons' }).click();
  for (const side of ['Keyboard and mouse', 'Controller']) {
    await page.locator('[data-screen=controls] .chooser-card', { hasText: side }).click();
    await fits('controls', side === 'Controller' ? 'controls-pad' : 'controls');
  }
  for (let i = 0; i < 2; i++) await page.keyboard.press('Escape');

  await clickStart(page);
  await expect(page.locator('.crosshair')).toBeVisible();
  const parts = ['.standings', '.top-bar', '.zone-bar', '.tank-panel', '.weapon-bar', '.crosshair'];
  await eachSize('hud', async (width, height, label) => {
    const found = Object.entries(await boxes(page, parts));
    expect(found.map(([name]) => name).sort(), label).toEqual([...parts].sort());
    for (const [name, one] of found) {
      expect(one.left, `${name}, ${label}`).toBeGreaterThanOrEqual(0);
      expect(one.right, `${name}, ${label}`).toBeLessThanOrEqual(width);
      expect(one.bottom, `${name}, ${label}`).toBeLessThanOrEqual(height);
      for (const [other, two] of found) {
        const apart =
          name === other || one.right <= two.left || two.right <= one.left || one.bottom <= two.top || two.bottom <= one.top;
        expect(apart, `${name} and ${other} overlap, ${label}`).toBe(true);
      }
    }
  });
  expect(problems).toEqual([]);
});

test('settings work at once and are remembered', async ({ page }) => {
  const problems = watchProblems(page);
  await page.goto('/?mode=practice&bots=0');
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  const saved = () => savedSettings(page);
  const open = () => page.getByRole('button', { name: 'Settings', exact: true }).click();
  const card = (name: string) => page.locator('[data-screen=settings] .chooser-card', { hasText: name });

  await open();
  await page.getByLabel('Nature sounds').fill('0.2');
  await page.getByLabel('Mouse speed').fill('2');
  await page.getByLabel('Camera moves while walking').uncheck();
  await page.getByLabel('Show what is left in weapons').uncheck();
  await card('Low').click();
  expect(await saved()).toMatchObject({ ambienceVolume: 0.2, mouseSpeed: 2, viewMotion: false, weaponLevels: false, quality: 'low' });
  await shoot(page, 'settings');

  // Another look rebuilds the scene behind the menu.
  await card('Soft toy').click();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Done' }).click();
  await page.waitForTimeout(500);
  await shoot(page, 'menu-toy');

  // The mouse is twice as fast.
  await clickStart(page);
  await expect(page.locator('.crosshair')).toBeVisible();
  await page.waitForTimeout(500);
  const yaw = () => page.evaluate(() => window.__game!.localWorld.player.camera.yaw);
  const before = await yaw();
  await page.evaluate(() => document.dispatchEvent(new MouseEvent('mousemove', { movementX: 100 })));
  // 0.12 degrees per pixel, twice.
  await expect.poll(async () => Math.round(before - (await yaw())), { timeout: 15_000 }).toBe(24);
  await shoot(page, 'low-quality-toy');

  // Settings can also be changed during a pause, except the look.
  await page.evaluate(() => document.exitPointerLock());
  await open();
  await expect(card('High')).toBeVisible();
  await expect(card('Soft toy')).toBeHidden();
  await card('High').click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  expect(problems).toEqual([]);
});

test('the favourite weapon is shown and used', async ({ page }) => {
  const problems = watchProblems(page);
  await page.goto('/?mode=practice&bots=0');
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Weapons', exact: true }).click();
  for (const name of ['Water Gun', 'Water Balloon', 'Paint Blaster', 'Bubble Gun', 'Snowball Launcher', 'Foam Dart Blaster', 'Confetti Cannon', 'Slingshot']) {
    await page.locator('[data-screen=weapons] .chooser-card', { hasText: name }).click();
    await page.waitForTimeout(400);
    await shoot(page, `stage-${name.toLowerCase().replaceAll(' ', '-')}`);
  }
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'Practice' })).toBeEnabled();
  await page.getByRole('button', { name: 'Practice' }).click();
  await expect(page.locator('.crosshair')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.tank-name')).toHaveText('Slingshot');
  expect(problems).toEqual([]);
});

test('map, game and length are remembered, and Practice does not replace the game', async ({ page }) => {
  const problems = watchProblems(page);
  const open = async () => {
    await page.goto('/?bots=0');
    await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  };
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
  const card = (name: string) => page.locator('[data-screen=play] .chooser-card:visible', { hasText: name });
  const playing = () => page.evaluate(() => [window.__game!.current.map.id, window.__game!.world.match.secondsLeft > 180]);
  await open();
  await click('Play');
  await card('Backyard').click();
  await card('Golden Duck').click();
  await page.locator('.options-button:visible').click();
  await card('10 minutes').click();
  await click('Done');

  await open();
  await click('Play');
  await expect(card('Backyard').getByRole('radio')).toBeChecked();
  await expect(card('Golden Duck').getByRole('radio')).toBeChecked();
  await click('Back');

  await click('Practice');
  await expect(page.locator('.crosshair')).toBeVisible({ timeout: 15_000 });
  expect(await playing()).toEqual(['backyard', true]);
  await page.evaluate(() => document.exitPointerLock());
  await click('Main menu');
  await click('Play');
  await expect(card('Golden Duck').getByRole('radio')).toBeChecked();
  await click('Start');
  await expect(page.locator('.crosshair')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.message')).toContainText('Get the Golden Duck');
  expect(await savedSettings(page)).toMatchObject({ mapId: 'backyard', modeId: 'golden-duck', matchMinutes: 10 });
  expect(problems).toEqual([]);
});

test('a look that was shown before is used again, not made anew', async ({ page }) => {
  const problems = watchProblems(page);
  await page.goto('/?bots=0');
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  // Typed loosely: both are private.
  type Inside = { style: { id: string }; settings: { change(changes: { style: string }): void }; first?: unknown };
  const look = async (style: string) => {
    await page.evaluate((id) => (window.__game as unknown as Inside).settings.change({ style: id }), style);
    await expect.poll(() => page.evaluate(() => (window.__game as unknown as Inside).style.id)).toBe(style);
    // Until the session with it is there.
    await page.waitForTimeout(1000);
  };
  await look('cel');
  await page.evaluate(() => {
    const game = window.__game as unknown as Inside;
    game.first = game.style;
  });
  await look('toy');
  await look('cel');
  expect(await page.evaluate(() => (window.__game as unknown as Inside).first === (window.__game as unknown as Inside).style)).toBe(true);
  expect(problems).toEqual([]);
});
