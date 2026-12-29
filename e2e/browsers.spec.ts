import { expect, test } from '@playwright/test';
import { beginWith, clickStart, deleteAccount, newUser, PASSWORD, PIN } from './helpers';

/**
 * The most important things, in Chromium, Firefox and WebKit. Also runs against a
 * release, which has no `window.__game`, so it only looks at what players see.
 */

/** WebKit does not give the mouse away in this container. It is played by touch, as on an iPad. */
const byTouch = (browserName: string): boolean => browserName === 'webkit';

test.skip(({ browserName }) => browserName === 'firefox', 'Firefox cannot draw in 3D in this container');

test.beforeEach(({ page, browserName }) =>
  beginWith(page, { quality: 'low', controls: byTouch(browserName) ? 'touch' : 'auto' }),
);

// Also after a failed test, or its account would stay in the database.
test.afterEach(({ context }) => deleteAccount(context));

test('a match can be played and paused', async ({ page, browserName }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?map=playground&mode=capture-the-flag&bots=1');
  await page.locator('body[data-ready]').waitFor({ timeout: 120_000 });
  await clickStart(page);
  await expect(page.locator('.crosshair')).toBeVisible({ timeout: 30_000 });
  const shownNumber = async (selector: string) => parseInt((await page.locator(selector).textContent()) ?? '', 10);
  // Players begin in their base and look towards the other flag.
  const toFlag = () => shownNumber('.objective-distance');
  await expect.poll(toFlag).toBeGreaterThan(10);
  const before = await toFlag();
  if (byTouch(browserName)) {
    await page.mouse.move(200, 500);
    await page.mouse.down();
    await page.mouse.move(200, 300);
  } else await page.keyboard.down('KeyW');
  await expect.poll(async () => before - (await toFlag()), { timeout: 40_000 }).toBeGreaterThan(1);
  if (byTouch(browserName)) await page.mouse.up();
  else await page.keyboard.up('KeyW');
  const ammo = () => shownNumber('.tank-count');
  const full = await ammo();
  expect(full).toBeGreaterThan(0);
  if (byTouch(browserName)) await page.locator('.touch-fire').hover();
  await page.mouse.down();
  await expect.poll(ammo, { timeout: 40_000 }).toBeLessThan(full);
  await page.mouse.up();
  await page.screenshot({ path: `docs/screenshots/browser-${browserName}.png` });
  if (byTouch(browserName)) await page.locator('.touch-pause').click();
  else await page.evaluate(() => document.exitPointerLock());
  await expect(page.getByText('Take a break.')).toBeVisible();
  expect(errors).toEqual([]);
});

test('menus and accounts work', async ({ page, browserName }) => {
  await page.goto('/');
  await expect(page.locator('.profile-button')).toHaveText('Sign in', { timeout: 120_000 });
  for (const [link, title] of [['Character', 'Your character'], ['Settings', 'Settings'], ['Help', 'Help']] as const) {
    await page.getByRole('button', { name: link, exact: true }).click();
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
  }
  await page.locator('.profile-button').click();
  await page.getByRole('button', { name: 'New account' }).click();
  await page.getByLabel('Made-up user name').fill(`${newUser()}${browserName[0]}`);
  await page.getByLabel(/^Password/).fill(PASSWORD);
  await page.getByLabel(/^PIN for the parents/).fill(PIN);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('button', { name: 'I have written it down' }).click();
  await expect(page.getByText('Your progress')).toBeVisible();
  await page.reload();
  await expect(page.locator('.profile-button')).toContainText('Level 1', { timeout: 120_000 });
});
