import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { ES } from '../src/i18n/es';
import type { Message } from '../src/i18n/language';
import { beginWith, clickStart, deleteAccount, placePlayer, savedSettings, shoot, signUp, watchProblems } from './helpers';

const open = async (page: Page, query = 'mode=practice&bots=0', settings: Record<string, unknown> = {}) => {
  await beginWith(page, { quality: 'low', ...settings });
  await page.goto(`/?${query}`);
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
};

const focused = (page: Page) => page.locator(':focus');
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true, level: 1 });

/** Goes to a button with the Tab key only, and presses it. */
async function tabTo(page: Page, name: string): Promise<void> {
  const button = page.getByRole('button', { name, exact: true });
  for (let i = 0; i < 60; i++) {
    if (await button.evaluate((node) => node === document.activeElement)) return page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
  }
  throw new Error(`"${name}" cannot be reached with the Tab key`);
}

/** Everything that the Tab key reaches has to be inside the window, and has to show that it has the focus. */
async function tabThrough(page: Page, screen: string): Promise<void> {
  let reached = 0;
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press('Tab');
    const found = await page.evaluate(() => {
      const node = document.activeElement;
      // After the last one, the browser itself has the focus.
      if (!node || node === document.body) return null;
      const seen = node.closest('.chooser-card') ?? node;
      const { left, top, right, bottom } = seen.getBoundingClientRect();
      const style = getComputedStyle(seen);
      return {
        name: node.getAttribute('aria-label') ?? (seen.textContent || node.tagName),
        inside: right > left && bottom > top && left >= 0 && top >= 0 && right <= innerWidth + 1 && bottom <= innerHeight + 1,
        ring: style.outlineStyle === 'solid' && parseFloat(style.outlineWidth) >= 2 && style.boxShadow !== 'none',
      };
    });
    if (!found) break;
    reached++;
    expect(found, `${screen}: ${found.name}`).toMatchObject({ inside: true, ring: true });
  }
  expect(reached, screen).toBeGreaterThan(0);
}

async function expectAccessible(page: Page, screen: string): Promise<void> {
  // Colours cannot be judged while a panel is still fading in.
  await page.evaluate(async () => {
    const panel = [...document.querySelectorAll('.panel')].find((one) => one.getClientRects().length > 0);
    // Buttons also have transitions of their own.
    await Promise.allSettled((panel?.getAnimations({ subtree: true }) ?? []).map(({ finished }) => finished));
  });
  // The picture of the game lies behind everything and belongs to no part of the page.
  const { violations } = await new AxeBuilder({ page }).exclude('#game').analyze();
  expect(
    violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target.join(' ')).join(', ')}`),
    screen,
  ).toEqual([]);
}

const SCREENS = [
  ['Play', 'Choose a game'],
  ['Play together', 'Play together'],
  ['Character', 'Your character'],
  ['Weapons', 'Weapons'],
  ['Settings', 'Settings'],
  ['Help', 'Help'],
] as const;

test('the room works with the keyboard, and news does not move the focus', async ({ page, browser }) => {
  test.slow();
  const problems = watchProblems(page);
  await open(page);
  await tabTo(page, 'Play together');
  await tabTo(page, 'New room');
  await expect(page.locator('.room-code')).toHaveText(/^[A-Z]{6}$/);
  const code = (await page.locator('.room-code').textContent())!;
  // This also waits until the panel has faded in.
  await expectAccessible(page, 'Your room');
  await tabThrough(page, 'Your room');

  const context = await browser.newContext();
  const guest = await context.newPage();
  await open(guest);
  await guest.getByRole('button', { name: 'Play together', exact: true }).click();
  await guest.getByLabel('Code of the room').fill(code);
  await guest.getByRole('button', { name: 'Join', exact: true }).click();
  const members = page.locator('.room-members li');
  await expect(members).toHaveCount(2);
  await expectAccessible(page, 'Your room with a guest');

  // Esc closes the page about bots and weapons, and a new room starts without it.
  const options = page.getByRole('button', { name: /^Bots and weapons:/ });
  const done = page.getByRole('button', { name: 'Done', exact: true });
  await options.click();
  await page.keyboard.press('Escape');
  await expect(done).toBeHidden();
  await expect(options).toBeFocused();

  // Redrawn by the press itself, and by news from the guest.
  await members.nth(1).getByRole('button', { name: 'Hide' }).press('Enter');
  const show = members.nth(1).getByRole('button', { name: 'Show' });
  await expect(show).toBeFocused();
  await guest.getByRole('button', { name: 'Another name' }).click();
  await page.waitForTimeout(500);
  await expect(show).toBeFocused();
  // With the guest gone, the focus stays in the list or next to it.
  await guest.getByRole('button', { name: 'Leave the room' }).click();
  await expect(members).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Another name' })).toBeFocused();
  await options.click();
  await page.getByRole('button', { name: 'Leave the room' }).click();
  await page.getByRole('button', { name: 'Play together', exact: true }).click();
  await page.getByRole('button', { name: 'New room', exact: true }).click();
  await expect(page.locator('.room-code')).toBeVisible();
  await expect(done).toBeHidden();
  await expect(options).toBeVisible();
  expect(problems).toEqual([]);
  await context.close();
});

test('all menus work with the keyboard alone', async ({ page }) => {
  test.slow();
  const problems = watchProblems(page);
  await open(page);
  // Nothing takes the focus before the player does anything.
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  await tabThrough(page, 'Home');
  await expectAccessible(page, 'Home');
  for (const [button, title] of SCREENS) {
    await tabTo(page, button);
    await expect(heading(page, title)).toBeFocused();
    await tabThrough(page, title);
    await expectAccessible(page, title);
    await page.keyboard.press('Escape');
    await expect(focused(page)).toHaveText(button);
  }

  await tabTo(page, 'Sign in');
  await expect(page.getByLabel('User name')).toBeFocused();
  await expectAccessible(page, 'Sign in');
  await tabTo(page, 'Forgot the password?');
  await expectAccessible(page, 'Forgot the password?');
  await tabTo(page, 'Back');
  await tabTo(page, 'New account');
  await expectAccessible(page, 'New account');
  await page.keyboard.press('Escape');
  await expect(focused(page)).toHaveText('Sign in');

  // Two steps down, and the same two back up.
  await tabTo(page, 'Settings');
  await tabTo(page, 'Keys and buttons');
  await expect(heading(page, 'Keys and buttons')).toBeFocused();
  await tabThrough(page, 'Keys and buttons');
  await expectAccessible(page, 'Keys and buttons');
  await page.keyboard.press('Escape');
  await expect(focused(page)).toHaveText('Keys and buttons');
  await tabTo(page, 'Easier to play');
  await expect(heading(page, 'Easier to play')).toBeFocused();
  await tabThrough(page, 'Easier to play');
  await expectAccessible(page, 'Easier to play');
  await page.keyboard.press('Escape');
  await expect(focused(page)).toHaveText('Easier to play');
  await page.keyboard.press('Escape');
  await expect(focused(page)).toHaveText('Settings');

  await tabTo(page, 'Practice');
  await expect(page.locator('.crosshair')).toBeVisible();
  for (let i = 0; i < 2; i++) {
    await page.evaluate(() => document.exitPointerLock());
    await expect(heading(page, 'Paused')).toBeFocused();
    if (i === 0) {
      await tabThrough(page, 'Paused');
      await expectAccessible(page, 'Paused');
      // Browsers do not give the mouse away again at once.
      await page.waitForTimeout(1500);
      await tabTo(page, 'Keep playing');
      await expect(page.locator('.crosshair')).toBeVisible();
    }
  }
  expect(problems).toEqual([]);
});

test('cards, sliders and bars tell screen readers what they show', async ({ page, context }) => {
  const problems = watchProblems(page);
  await signUp(context, 5);
  try {
    // The page is told that things are locked, which the server does not do as it is set up.
    await page.route('**/api/config', async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...((await response.json()) as object), lockItems: true } });
    });
    await open(page);
    await page.locator('.profile-button').click();
    await expect(heading(page, 'Your progress')).toBeFocused();
    await expect(page.getByRole('meter', { name: 'Way to level 2' })).toHaveAttribute('aria-valuetext', '0%');
    await expect(page.locator('.sticker', { hasText: 'Not earned yet' })).toHaveCount(12);
    await expectAccessible(page, 'Your progress');
    await page.keyboard.press('Escape');

    // Locked things can be reached and explain themselves, but the choice stays.
    await page.getByRole('button', { name: 'Character' }).click();
    const hats = page.getByRole('group', { name: 'Hat' });
    const chosen = hats.locator('.chooser-card:has(:checked)');
    const locked = hats.getByRole('radio', { name: 'Beanie' });
    await expect(locked).toHaveAttribute('aria-disabled', 'true');
    await chosen.getByRole('radio').focus();
    for (let i = 0; i < 8 && !(await locked.evaluate((node) => node === document.activeElement)); i++) {
      await page.keyboard.press('ArrowRight');
    }
    await expect(locked).toBeFocused();
    await expect(locked).not.toBeChecked();
    await expect(page.getByRole('status').filter({ hasText: 'Beanie: Reach level 2' })).toBeVisible();
    await expect(hats.getByRole('radio', { checked: true })).toHaveCount(1);
    await expectAccessible(page, 'Your character, with locked things');
    await shoot(page, 'focus-locked');

    // The ring of the focus and the ring of the chosen colour are both there.
    await page.getByRole('radio', { name: 'Pink' }).click();
    await page.keyboard.press('ArrowLeft');
    await shoot(page, 'focus-color');
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Weapons', exact: true }).click();
    await expect(page.locator('[data-screen=weapons]').getByRole('meter')).not.toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const slider = page.getByRole('slider', { name: 'Nature sounds', exact: true });
    await slider.fill('0.2');
    await expect(slider).toHaveAttribute('aria-valuetext', '20%');
    expect(problems).toEqual([]);
  } finally {
    await deleteAccount(context);
  }
});

test('bars and choices stay visible in high contrast', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await open(page);
  await page.getByRole('button', { name: 'Weapons', exact: true }).click();
  const look = (selector: string) => page.locator(selector).first().evaluate((node) => getComputedStyle(node).background);
  expect(await look('.rating-bar')).toContain('gradient');
  const card = '[data-screen=weapons] .chooser-card';
  expect(await look(`${card}:has(:checked)`)).not.toBe(await look(`${card}:not(:has(:checked))`));
  await page.waitForTimeout(400);
  await shoot(page, 'high-contrast');
});

const EASIER = '[data-screen=easier]';

test('the options for easier playing work and are remembered', async ({ page }) => {
  const problems = watchProblems(page);
  await open(page, 'mode=splash-battle');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Easier to play' }).click();
  const size = () => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  const normal = await size();
  const card = (name: string) => page.locator(`${EASIER} .chooser-card`, { hasText: name });
  await card('Largest').click();
  expect((await size()) / normal).toBeCloseTo(1.4);
  await page.getByLabel('Less movement on the screen').check();
  await expect(page.locator('html')).toHaveClass(/calm/);
  await page.getByLabel('Messages stay longer').check();
  await page.getByLabel('Press once to spray').check();
  await page.getByLabel('Always run').check();
  await page.getByLabel('Aiming help').check();
  await page.waitForTimeout(300);
  await shoot(page, 'easier-largest');
  await card('Normal').click();
  await page.waitForTimeout(300);
  await shoot(page, 'easier');
  expect(await savedSettings(page)).toMatchObject({
    textSize: 'normal', calmMotion: true, longMessages: true, pressOnce: true, alwaysRun: true, pointerAimHelp: true,
  });
  for (let i = 0; i < 2; i++) await page.keyboard.press('Escape');
  await clickStart(page);
  await expect(page.locator('.crosshair')).toBeVisible();
  expect(await page.locator('.message').evaluate((node) => getComputedStyle(node).animationDuration)).toBe('6s');
  expect(problems).toEqual([]);
});

test('the level of the bots is chosen with the game and remembered', async ({ page }) => {
  const problems = watchProblems(page);
  await open(page, 'mode=splash-battle', { botMood: 'peaceful' });
  const attackers = () => page.evaluate(() => window.__game!.localWorld.bots.bots[0]!.config.maxAttackers);
  const level = (name: string) => page.locator('[data-screen=play] .chooser-card', { hasText: name });
  // The choice of an older version still counts.
  expect(await attackers()).toBe(0);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(level('Peaceful').locator('input')).toBeChecked();
  await level('Expert').click();
  await expect(page.getByText('Very fast and accurate')).toBeVisible();
  await expect.poll(attackers).toBe(4);
  expect(await savedSettings(page)).toMatchObject({ botLevel: 'expert' });
  await shoot(page, 'bot-levels');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('.crosshair')).toBeVisible();
  expect(await attackers()).toBe(4);

  await page.goto('/?mode=splash-battle&level=hard');
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  expect(await attackers()).toBe(3);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(level('Hard').locator('input')).toBeChecked();
  expect(await savedSettings(page)).toMatchObject({ botLevel: 'expert' });
  expect(problems).toEqual([]);
});

test('the number of bots and the weapons are chosen with the game and remembered', async ({ page }) => {
  const problems = watchProblems(page);
  await open(page, 'mode=practice');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const opener = page.getByRole('button', { name: 'Bots and weapons' });
  const options = page.locator('[data-screen=play] .match-options');
  await expect(opener).toHaveText('Usual bots, Everything');
  // With the keyboard only.
  await opener.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Bots and weapons' })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('Water Gun, Water Balloon.')).toBeVisible();
  await expectAccessible(page, 'Bots and weapons');
  await options.locator('.chooser-card', { hasText: 'My choice' }).click();
  await options.getByLabel('Water Balloon').uncheck();
  // The last one stays.
  await options.getByLabel('Water Gun').click();
  await expect(options.getByLabel('Water Gun')).toBeChecked();
  await options.getByLabel('Slingshot').check();
  await options.getByLabel('Where a hit lands counts').check();
  await shoot(page, 'match-options');
  await expectAccessible(page, 'My choice');
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
  await expect(opener).toHaveText('7 bots, 2 weapons, hits by zone');
  expect(await savedSettings(page)).toMatchObject({ botCount: 7, matchWeapons: ['water-gun', 'slingshot'], hitZones: true });
  const world = () => page.evaluate(() => window.__game!.localWorld.bots.bots.length);
  await expect.poll(world).toBe(7);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('.crosshair')).toBeVisible();
  await expect(page.locator('.weapon-slot:visible')).toHaveCount(2);
  await page.keyboard.press('Digit3');
  await expect(page.locator('.weapon-active')).toContainText('Slingshot');
  await page.keyboard.press('Digit2');
  await page.waitForTimeout(300);
  await expect(page.locator('.weapon-active')).toContainText('Slingshot');
  await shoot(page, 'few-weapons');

  // The address counts first. Territory Control adds its own weapon.
  await page.goto('/?mode=territory-control&weapons=Only%20water&bots=2&zones=0');
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(opener).toHaveText('2 bots, Only water');
  await opener.click();
  await expect(page.getByText('Territory Control always has the Paint Blaster, too.')).toBeVisible();
  expect(problems).toEqual([]);
});

/** Nothing may need scrolling to the side, or be cut off there. */
async function expectNoSidewaysScrolling(page: Page, screen: string): Promise<void> {
  const found = await page.locator(`[data-screen=${screen}]`).evaluate((node) => {
    const { left, right, top, bottom } = node.getBoundingClientRect();
    return { tooWide: node.scrollWidth - node.clientWidth, inside: left >= 0 && right <= innerWidth && top >= -1 && bottom <= innerHeight + 1 };
  });
  expect(found.tooWide, screen).toBeLessThanOrEqual(1);
  expect(found.inside, screen).toBe(true);
}

const LARGEST = [
  ['a small window', { viewport: { width: 1024, height: 768 } }],
  ['a phone', { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }],
  ['a tablet', { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true }],
] as const;

// Spanish texts are longer.
for (const [device, options, language] of LARGEST.flatMap(([device, options]) => (['en', 'es'] as const).map((one) => [device, options, one] as const))) {
  test(`the largest text fits on ${device} (${language})`, async ({ browser }) => {
    const context = await browser.newContext(options);
    const page = await context.newPage();
    await open(page, 'mode=territory-control&map=playground', { language, textSize: 'largest', calmMotion: true });
    const name = device.split(' ').at(-1)! + (language === 'en' ? '' : `-${language}`);
    const screens = { home: null, account: 'Sign in', play: 'Play', together: 'Play together', character: 'Character', weapons: 'Weapons', help: 'Help', settings: 'Settings' } as const;
    const touch = 'isMobile' in options;
    // A click would switch to the layout for the mouse.
    const press = (text: Message) => {
      const button = page.getByRole('button', { name: language === 'en' ? text : ES.messages[text], exact: true });
      return touch ? button.tap() : button.click();
    };
    for (const [screen, link] of Object.entries(screens)) {
      if (link) await press(link);
      await expectNoSidewaysScrolling(page, screen);
      await shoot(page, `largest-${name}-${screen}`);
      if (screen === 'home') {
        const [corner, buttons] = [(await page.locator('.profile-button').boundingBox())!, (await page.locator('.home-buttons').boundingBox())!];
        expect(buttons.x + buttons.width <= corner.x || buttons.y >= corner.y + corner.height, 'the corner is free').toBe(true);
      }
      if (link && link !== 'Settings') await page.keyboard.press('Escape');
    }
    for (const [screen, link] of [['controls', 'Keys and buttons'], ['easier', 'Easier to play']] as const) {
      await press(link);
      await expectNoSidewaysScrolling(page, screen);
      await shoot(page, `largest-${name}-${screen}`);
      await page.keyboard.press('Escape');
    }
    await page.keyboard.press('Escape');

    await press('Play');
    await press('Start');
    await expect(page.locator('.crosshair')).toBeVisible();
    // Every area has an owner, so all symbols are there.
    await page.evaluate(() => {
      const territory = window.__game!.localWorld.territory!;
      territory.tiles.forEach((tile, i) => territory.setOwner(i, tile.zone % 2 ? 'orange' : 'blue'));
    });
    await expect(page.locator('.zone-symbol')).toHaveText(['●', '▲', '●', '▲', '●']);
    await expect(page.locator('.standings .team-symbol')).toHaveCount(2);
    await page.waitForTimeout(300);
    await shoot(page, `largest-${name}-hud`);
    const parts = ['.standings', '.top-bar', '.zone-bar', '.tank-panel', '.weapon-bar', ...(touch ? ['.touch-fire', '.touch-jump', '.touch-reload', '.touch-pause'] : ['.crosshair'])];
    const boxes = await Promise.all(parts.map(async (part) => ({ part, box: (await page.locator(part).boundingBox())! })));
    const { width, height } = options.viewport;
    for (const { part, box: a } of boxes) {
      expect(a.x >= 0 && a.y >= 0 && a.x + a.width <= width && a.y + a.height <= height, `${part} is inside`).toBe(true);
      for (const { part: other, box: b } of boxes) {
        const apart = part === other || a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
        expect(apart, `${part} and ${other} overlap`).toBe(true);
      }
    }
    await context.close();
  });
}

test('the menu stands still if the system asks for less movement', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const camera = () =>
    page.evaluate(() => {
      const { x, y, z } = window.__game!.current.camera.getPosition();
      return [x, y, z].map((value) => value.toFixed(4)).join();
    });
  await expect(page.locator('html')).toHaveClass(/calm/);
  const before = await camera();
  await page.waitForTimeout(700);
  expect(await camera()).toBe(before);
  await page.getByRole('button', { name: 'Weapons', exact: true }).click();
  await page.waitForTimeout(300);
  await shoot(page, 'calm-weapon');
  await page.keyboard.press('Escape');
  // Followed at once, as long as the player has not chosen.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('html')).not.toHaveClass(/calm/);
  await expect.poll(camera).not.toBe(before);
});

test('a bot behind the player shows where it is', async ({ page }) => {
  const problems = watchProblems(page);
  await open(page, 'mode=practice&bots=1');
  await page.getByRole('button', { name: 'Practice' }).click();
  await expect(page.locator('.crosshair')).toBeVisible();
  await placePlayer(page, [0, 0.05, 14, 0, 0]);
  const arc = page.locator('.warned-from');
  await expect(arc).toHaveCSS('opacity', '0');
  await page.evaluate(() => {
    const [bot] = window.__game!.localWorld.bots.bots;
    // Bots begin with a rest, and the group has one, too. This one looks for the player every step.
    bot!.movement.teleport({ x: 0, y: 0.05, z: 18 });
    window.setInterval(() => {
      if (!bot!.isAttacking) bot!.movement.teleport({ x: 0, y: 0.05, z: 18 });
    }, 20);
  });
  await expect(arc).toHaveClass(/warned-from-shown/, { timeout: 60_000 });
  await shoot(page, 'warned');
  const angle = await arc.evaluate((node) => parseFloat(node.style.getPropertyValue('--angle')));
  expect(Math.cos((angle * Math.PI) / 180), 'behind').toBeLessThan(-0.7);
  expect(problems).toEqual([]);
});

test('one press sprays, running needs no key, and keys turn the view', async ({ page }) => {
  const problems = watchProblems(page);
  await open(page, 'mode=practice&bots=0', {
    pressOnce: true, alwaysRun: true, keys: { lookLeft: ['KeyJ'], lookUp: ['KeyI'], use: ['KeyF'] },
  });
  await tabTo(page, 'Practice');
  await expect(page.locator('.crosshair')).toBeVisible();
  await placePlayer(page, [0, 0.05, 14, 0, 0]);
  const state = () =>
    page.evaluate(() => {
      const { player, weapons } = window.__game!.world;
      const { x, z } = player.movement.velocity;
      return { ammo: weapons.active.ammo, firing: weapons.isFiring, speed: Math.hypot(x, z), yaw: player.camera.yaw, pitch: player.camera.pitch };
    });
  const SLOW = { timeout: 20_000 };
  const before = await state();
  await page.keyboard.press('KeyF');
  await expect.poll(async () => before.ammo - (await state()).ammo, SLOW).toBeGreaterThan(5);
  await page.keyboard.press('KeyF');
  await expect.poll(async () => (await state()).firing, SLOW).toBe(false);

  await page.keyboard.down('KeyJ');
  await expect.poll(async () => (await state()).yaw, SLOW).toBeGreaterThan(before.yaw + 20);
  await page.keyboard.up('KeyJ');
  await page.keyboard.down('KeyI');
  await expect.poll(async () => (await state()).pitch, SLOW).toBeGreaterThan(before.pitch + 10);
  await page.keyboard.up('KeyI');
  await placePlayer(page, [0, 0.05, 14, 0, 0]);
  await page.keyboard.down('KeyW');
  // Walking is 5 metres per second, running 8.
  await expect.poll(async () => (await state()).speed, { ...SLOW, intervals: [50] }).toBeGreaterThan(6);
  await page.keyboard.up('KeyW');
  expect(problems).toEqual([]);
});

test('zooming the browser makes the text of the menus larger', async ({ browser }) => {
  const sizeOfText = async (width: number, height: number): Promise<number> => {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    await page.goto('/');
    const size = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    await context.close();
    return size;
  };
  // Zoomed to 200%, a window of 1280 by 720 has half as many CSS pixels, each twice as large.
  expect((await sizeOfText(640, 360)) * 2).toBeGreaterThanOrEqual((await sizeOfText(1280, 720)) * 2);
});
