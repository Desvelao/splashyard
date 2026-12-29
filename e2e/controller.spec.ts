import { expect, test, type Page } from '@playwright/test';
import { beginWith, placePlayer, savedSettings, shoot, watchProblems } from './helpers';

/** Without a graphics card the game runs in slow motion. */
const SLOW = { timeout: 30_000 };
const [A, B, RB, RT, START, UP, DOWN, LEFT, RIGHT] = [0, 1, 5, 7, 9, 12, 13, 14, 15];

interface FakePad {
  id: string;
  index: number;
  connected: boolean;
  mapping: string;
  axes: number[];
  buttons: Array<{ pressed: boolean; value: number }>;
}
declare global {
  interface Window {
    __pad: FakePad;
  }
}

/** A pretended controller. */
async function plugIn(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.__pad = {
      id: 'Xbox Wireless Controller',
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    };
    navigator.getGamepads = () => (window.__pad.connected ? [window.__pad as unknown as Gamepad] : [null]);
  });
  await beginWith(page, { quality: 'low' });
}

const push = (page: Page, axes: number[]) => page.evaluate((axes) => void (window.__pad.axes = axes), axes);
const hold = (page: Page, button: number, pressed: boolean) =>
  page.evaluate(([button, pressed]) => void (window.__pad.buttons[button] = { pressed, value: Number(pressed) }), [button, pressed] as const);
/** Long enough for a few pictures of the game. */
const frames = (page: Page) =>
  page.evaluate(() => new Promise<void>((done) => {
    let left = 3;
    const next = (): unknown => (left-- > 0 ? requestAnimationFrame(next) : done());
    next();
  }));
async function press(page: Page, ...buttons: number[]): Promise<void> {
  for (const button of buttons) {
    await hold(page, button, true);
    await frames(page);
    await hold(page, button, false);
    await frames(page);
  }
}

const open = async (page: Page, query = 'mode=practice&bots=0') => {
  await page.goto(`/?${query}`);
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
};
const state = (page: Page) =>
  page.evaluate(() => {
    const { player, weapons } = window.__game!.localWorld;
    const { x, y, z } = player.movement.position;
    return { x, y, z, yaw: player.camera.yaw, slot: weapons.activeIndex, ammo: weapons.active.ammo };
  });
const focused = (page: Page) => page.locator(':focus');

test('a whole match can be played with the controller', async ({ page }) => {
  const problems = watchProblems(page);
  await plugIn(page);
  await open(page);
  await press(page, DOWN);
  await expect(focused(page)).toHaveText('Play');
  await press(page, DOWN);
  await expect(focused(page)).toHaveText('Play together');
  await shoot(page, 'controller-home');
  await press(page, UP, A);
  await expect(focused(page)).toHaveText('Start');
  // The cards of the games, and back.
  await press(page, UP);
  await expect(page.locator('[data-screen=play] input:focus')).toHaveCount(1);
  await press(page, B);
  await expect(focused(page)).toHaveText('Play');
  await press(page, A);
  await expect(focused(page)).toHaveText('Start');
  await hold(page, A, true);
  await expect(page.locator('.crosshair')).toBeVisible();
  await page.waitForTimeout(500);
  expect((await state(page)).y, 'the button that started the match does not jump').toBeLessThan(0.1);
  await hold(page, A, false);

  await placePlayer(page, [0, 0.05, 14, 0, 0]);
  const before = await state(page);
  await push(page, [0, -1, 0.8, 0]);
  await expect.poll(async () => before.yaw - (await state(page)).yaw, SLOW).toBeGreaterThan(5);
  await push(page, [0, -1, 0, 0]);
  await expect.poll(async () => before.z - (await state(page)).z, SLOW).toBeGreaterThan(1);
  await push(page, [0, 0, 0, 0]);
  await hold(page, A, true);
  await expect.poll(async () => (await state(page)).y, { ...SLOW, intervals: [30] }).toBeGreaterThan(0.3);
  await hold(page, A, false);
  await hold(page, RT, true);
  await expect.poll(async () => (await state(page)).ammo, SLOW).toBeLessThan(before.ammo);
  await shoot(page, 'controller-match');
  await hold(page, RT, false);
  await press(page, RB);
  await expect.poll(async () => (await state(page)).slot, SLOW).toBe(1);
  // The keyboard still works.
  await page.keyboard.press('Digit4');
  await expect.poll(async () => (await state(page)).slot, SLOW).toBe(3);

  await press(page, START);
  await expect(page.getByText('Take a break.')).toBeVisible();
  await press(page, START);
  await expect(page.locator('.crosshair')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('Take a break.')).toBeVisible();
  await press(page, START);
  await expect(page.locator('.crosshair')).toBeVisible();
  // Pulled out.
  await page.evaluate(() => void (window.__pad.connected = false));
  await expect(page.getByText('Take a break.')).toBeVisible();
  expect(problems).toEqual([]);
});

test('settings can be changed with the controller', async ({ page }) => {
  const problems = watchProblems(page);
  await plugIn(page);
  await open(page);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Keys and buttons' }).click();
  await page.locator('[data-screen=controls] .chooser-card', { hasText: 'Controller' }).click();
  await page.getByLabel('Controller speed').focus();
  await press(page, RIGHT, RIGHT, LEFT);
  const saved = () => savedSettings(page);
  expect((await saved()).padSpeed).toBeCloseTo(1.05);

  // Another button for jumping, chosen with the controller itself.
  await page.getByRole('button', { name: /^Jump, 1/ }).focus();
  await press(page, A);
  await expect(page.locator('.binding-waiting')).toHaveCount(1);
  await press(page, 3);
  await expect(page.getByRole('button', { name: /^Jump, 1/ })).toHaveText('Y');
  await expect(page.locator('.binding-waiting')).toHaveCount(0);
  // The picture takes longer than the game waits, so it is taken on its own.
  await press(page, A);
  await shoot(page, 'controls-waiting');
  await expect(page.locator('.binding-waiting')).toHaveCount(0, { timeout: 15_000 });
  await press(page, B);
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await press(page, B);
  await page.reload();
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  await press(page, DOWN);
  await page.getByRole('button', { name: 'Help', exact: true }).focus();
  await press(page, A);
  await expect(page.locator('.controls dt', { hasText: /^Y$/ })).toBeVisible();
  await shoot(page, 'controller-help');
  await press(page, B);
  await page.getByRole('button', { name: 'Practice' }).focus();
  await press(page, A);
  await expect(page.locator('.crosshair')).toBeVisible();
  await hold(page, 3, true);
  await expect.poll(async () => (await state(page)).y, { ...SLOW, intervals: [30] }).toBeGreaterThan(0.3);
  expect(problems).toEqual([]);
});

test('keys can be changed, and are remembered', async ({ page }) => {
  const problems = watchProblems(page);
  await open(page);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Keys and buttons' }).click();
  const field = (name: string) => page.getByRole('button', { name: new RegExp(`^${name}, 1`) });
  const waiting = page.locator('.binding-waiting');

  await field('Jump').click();
  await page.keyboard.press('Escape');
  await expect(waiting).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Keys and buttons' })).toBeVisible();
  await expect(field('Jump')).toHaveText('Space');

  // Swapped. Space must not press the field again.
  await field('Refill').click();
  await page.keyboard.press('Space');
  await expect(field('Refill')).toHaveText('Space');
  await expect(field('Jump')).toHaveText('R');
  await expect(waiting).toHaveCount(0);

  await field('Sound on or off').click();
  await page.keyboard.press('F5');
  await expect(page.getByText('This key is needed by the browser.')).toBeVisible();
  await page.getByRole('button', { name: 'Jump, 2' }).click();
  await page.keyboard.press('KeyM');
  await expect(page.getByText('This is the only one for "Sound on or off".')).toBeVisible();

  // A mouse button, and a click elsewhere.
  await field('Use weapon').click();
  await field('Use weapon').click({ button: 'right' });
  await expect(field('Use weapon')).toHaveText('Right button');
  await expect(waiting).toHaveCount(0);
  await field('Forward').click();
  await expect(waiting).toHaveCount(1);
  await page.getByRole('heading', { name: 'Keys and buttons' }).click();
  await expect(waiting).toHaveCount(0);
  await field('Weapon 4').click();
  await page.keyboard.press('KeyG');
  await expect(field('Weapon 4')).toHaveText('G');

  await page.reload();
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Practice' }).click();
  await expect(page.locator('.crosshair')).toBeVisible();
  await expect(page.locator('.weapon-key').nth(3)).toHaveText('G');
  const full = (await state(page)).ammo;
  await page.mouse.down({ button: 'right' });
  await expect.poll(async () => (await state(page)).ammo, SLOW).toBeLessThan(full);
  await page.mouse.up({ button: 'right' });
  await page.keyboard.press('KeyG');
  await expect.poll(async () => (await state(page)).slot, SLOW).toBe(3);
  await page.keyboard.press('KeyR');
  await expect.poll(async () => (await state(page)).y, { ...SLOW, intervals: [30] }).toBeGreaterThan(0.3);
  await page.evaluate(() => document.exitPointerLock());

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Keys and buttons' }).click();
  await page.getByRole('button', { name: 'Back to normal' }).click();
  await expect(field('Jump')).toHaveText('Space');
  expect(problems).toEqual([]);
});
