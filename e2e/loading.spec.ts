import { expect, test } from '@playwright/test';
import { shoot } from './helpers';

const problem = '#problem';

test('the loading screen is there before the game', async ({ page }) => {
  let go = (): void => {};
  const held = new Promise<void>((resolve) => (go = resolve));
  await page.route('**/src/start.ts*', async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#loading')).toBeVisible();
  await shoot(page, 'loading');
  go();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#loading')).toHaveCount(0);
});

test('missing 3D graphics are explained', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto('/');
  await expect(page.locator(problem)).toContainText('WebGL');
  await shoot(page, 'problem-graphics');
});

test('missing files and lost graphics can be repaired by loading again', async ({ page }) => {
  await page.route('**/src/start.ts*', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator(problem)).toHaveAttribute('data-problem', 'files');
  await page.unroute('**/src/start.ts*');
  await page.getByRole('button', { name: 'Load again' }).click();
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  await expect(page.locator(problem)).toHaveCount(0);
  await page.evaluate(() => {
    const gl = document.querySelector<HTMLCanvasElement>('#game')!.getContext('webgl2')!;
    gl.getExtension('WEBGL_lose_context')!.loseContext();
  });
  await expect(page.locator(problem)).toHaveAttribute('data-problem', 'lost', { timeout: 15_000 });
});

test('the error screen takes the keyboard and the controller', async ({ page }) => {
  await page.addInitScript(() => {
    const pad = { pressed: false };
    Object.assign(window, { pad });
    navigator.getGamepads = () => [{ buttons: [pad] } as unknown as Gamepad];
  });
  await page.goto('/');
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  await page.evaluate(() => window.dispatchEvent(new Event('vite:preloadError')));
  const again = page.getByRole('button', { name: 'Load again' });
  await expect(again).toBeFocused();
  // Nothing behind can be reached.
  await page.keyboard.press('Tab');
  await expect(page.locator('.menu button:focus')).toHaveCount(0);
  await expect(page.locator('.menu')).toHaveAttribute('inert', '');
  const reloaded = page.waitForEvent('load');
  await page.evaluate(() => void ((window as unknown as { pad: { pressed: boolean } }).pad.pressed = true));
  await reloaded;
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  await expect(page.locator(problem)).toHaveCount(0);
});
