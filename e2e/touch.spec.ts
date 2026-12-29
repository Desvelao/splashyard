import { expect, test, type Browser, type BrowserContext, type CDPSession, type Page } from '@playwright/test';
import { api, closeWindows, PIN, placePlayer, shoot, signUp, skipToEnd, watchProblems } from './helpers';

test.skip(({ browserName }) => browserName !== 'chromium', 'Several fingers can only be pretended in Chromium');

const PHONE = { width: 844, height: 390 };
const SMALL_PHONE = { width: 667, height: 375 };
const TABLET = { width: 1180, height: 820 };

/** Fingers on the screen. */
class Hand {
  private readonly points = new Map<number, { x: number; y: number }>();

  constructor(private readonly session: CDPSession) {}

  async down(id: number, x: number, y: number): Promise<void> {
    this.points.set(id, { x, y });
    await this.send('touchStart');
  }

  async move(id: number, x: number, y: number): Promise<void> {
    this.points.set(id, { x, y });
    await this.send('touchMove');
  }

  async up(id: number): Promise<void> {
    this.points.delete(id);
    // Tells which fingers are left.
    await this.send(this.points.size > 0 ? 'touchMove' : 'touchEnd');
  }

  private async send(type: 'touchStart' | 'touchMove' | 'touchEnd'): Promise<void> {
    const touchPoints = type === 'touchEnd' ? [] : [...this.points].map(([id, point]) => ({ id, ...point }));
    await this.session.send('Input.dispatchTouchEvent', { type, touchPoints });
  }
}

const windows: BrowserContext[] = [];
// Only those with an account. Also after a failed test.
test.afterEach(() => closeWindows(windows));

async function open(browser: Browser, viewport: { width: number; height: number }, query: string, account = false) {
  const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  if (account) {
    windows.push(context);
    const { profiles } = await signUp(context, viewport.width % 20);
    await api(context, '/profile/limits', { profile: profiles[0]!.id, together: 'always', dailyMinutes: null, pin: PIN });
  }
  const page = await context.newPage();
  const problems = watchProblems(page);
  await page.goto(`/?${query}`);
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  return { context, page, problems, hand: new Hand(await context.newCDPSession(page)) };
}

const tap = (page: Page, name: string) => page.locator('button:visible', { hasText: new RegExp(`^${name}$`) }).tap();
const middle = async (page: Page, selector: string) => {
  const { x, y, width, height } = (await page.locator(selector).boundingBox())!;
  return [x + width / 2, y + height / 2] as const;
};
const state = (page: Page) =>
  page.evaluate(() => {
    const { player, weapons } = window.__game!.world;
    const { x, y, z } = player.movement.position;
    return { x, y, z, yaw: player.camera.yaw, pitch: player.camera.pitch, slot: weapons.activeIndex, ammo: weapons.active.ammo };
  });

test('a whole match can be played by touch', async ({ browser }) => {
  test.slow();
  const { context, page, problems, hand } = await open(browser, PHONE, 'mode=practice&bots=0');
  expect(await page.evaluate(() => window.__game!.current && document.documentElement.className)).toContain('touch-layout');
  await shoot(page, 'touch-home');
  await tap(page, 'Practice');
  await expect(page.locator('.touch')).toBeVisible();
  await placePlayer(page, [0, 0.05, 14, 0, 0]);
  await page.waitForTimeout(300);
  await shoot(page, 'touch-phone');

  // Walks with one thumb and looks around with the other, at the same time.
  const before = await state(page);
  await hand.down(1, 120, 260);
  await hand.move(1, 120, 190);
  await hand.down(2, 520, 150);
  await hand.move(2, 560, 150);
  await expect.poll(async () => before.z - (await state(page)).z, { timeout: 20_000 }).toBeGreaterThan(1);
  await shoot(page, 'touch-walking');
  await hand.up(2);
  await hand.up(1);
  const turned = await state(page);
  expect(turned.yaw).toBeLessThan(before.yaw - 3);
  await page.waitForTimeout(500);
  const stopped = await state(page);
  await page.waitForTimeout(500);
  expect(Math.abs((await state(page)).z - stopped.z)).toBeLessThan(0.05);

  // Weapons are tapped. The splash button also aims.
  await page.locator('.weapon-slot').nth(3).tap();
  await expect.poll(async () => (await state(page)).slot).toBe(3);
  const [fireX, fireY] = await middle(page, '.touch-fire');
  const full = await state(page);
  await hand.down(3, fireX, fireY);
  await expect.poll(async () => (await state(page)).ammo, { timeout: 20_000 }).toBeLessThan(full.ammo);
  await hand.move(3, fireX, fireY - 30);
  await expect.poll(async () => (await state(page)).pitch).toBeGreaterThan(full.pitch + 3);
  await hand.up(3);
  await page.waitForTimeout(700);
  const rested = (await state(page)).ammo;
  await page.waitForTimeout(500);
  expect((await state(page)).ammo).toBeGreaterThanOrEqual(rested);
  await page.locator('.touch-jump').tap();
  await expect.poll(async () => (await state(page)).y, { intervals: [30] }).toBeGreaterThan(0.2);

  await page.locator('.touch-pause').tap();
  await expect(page.getByText('Take a break.')).toBeVisible();
  await expect(page.locator('.touch')).toBeHidden();
  await tap(page, 'Keep playing');
  await expect(page.locator('.touch')).toBeVisible();
  // Another app, or the switched-off screen.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByText('Take a break.')).toBeVisible();
  await tap(page, 'Keep playing');
  await skipToEnd(page);
  await expect(page.getByRole('heading', { name: "Time's up!" })).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.touch')).toBeHidden();
  await shoot(page, 'touch-results');
  expect(problems).toEqual([]);
  await context.close();
});

test('phones show only the weapons of the match', async ({ browser }) => {
  const { context, page, problems } = await open(browser, PHONE, 'mode=practice&bots=0&weapons=Only%20water');
  await tap(page, 'Practice');
  await expect(page.locator('.touch')).toBeVisible();
  const slots = page.locator('.weapon-slot:visible');
  await expect(slots).toHaveCount(2);
  await slots.nth(1).tap();
  await expect.poll(async () => (await state(page)).slot).toBe(1);
  await shoot(page, 'touch-few-weapons');
  expect(problems).toEqual([]);
  await context.close();
});

test('screens suit phones and tablets', async ({ browser }) => {
  test.slow();
  for (const [name, size] of [['phone', PHONE], ['small-phone', SMALL_PHONE], ['tablet', TABLET]] as const) {
    const { context, page, problems } = await open(browser, size, 'mode=territory-control&map=playground');
    const screens = { home: null, account: 'Sign in', play: 'Play', together: 'Play together', character: 'Character', weapons: 'Weapons', settings: 'Settings', help: 'Help' };
    for (const [screen, link] of Object.entries(screens)) {
      if (link) await tap(page, link);
      await page.waitForTimeout(300);
      const label = `${screen} on a ${name}`;
      const found = await page.locator(`[data-screen=${screen}]`).evaluate((node) => {
        const { left, right, top, bottom } = node.getBoundingClientRect();
        const small = [...node.querySelectorAll<HTMLElement>('button, .chooser-card, input:not([type=radio], [type=checkbox])')]
          .filter((one) => one.getClientRects().length > 0 && Math.round(one.getBoundingClientRect().height) < 44)
          .map((one) => one.textContent || one.className);
        return { left, right, top, bottom, small, tooWide: node.scrollWidth - node.clientWidth };
      });
      expect(found.left, label).toBeGreaterThanOrEqual(0);
      expect(found.right, label).toBeLessThanOrEqual(size.width);
      expect(found.top, label).toBeGreaterThanOrEqual(0);
      expect(found.bottom, label).toBeLessThanOrEqual(size.height + 1);
      expect(found.small, `too small to tap: ${label}`).toEqual([]);
      expect(found.tooWide, label).toBeLessThanOrEqual(1);
      if (screen === 'play') await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeInViewport({ ratio: 1 });
      if (name !== 'small-phone') await shoot(page, `touch-${name}-${screen}`);
      if (screen === 'play') {
        await page.getByRole('button', { name: 'Bots and weapons' }).tap();
        await page.locator('[data-screen=play] .match-options .chooser-card', { hasText: 'My choice' }).tap();
        const small = await page.locator('[data-screen=play] .match-options').evaluate((node) =>
          [...node.querySelectorAll('.chooser-card, .setting, button')]
            .filter((one) => one.getClientRects().length > 0)
            .map((one) => one.getBoundingClientRect())
            .filter(({ width, height }) => Math.round(width) < 44 || Math.round(height) < 44).length,
        );
        expect(small, `too small to tap: options on a ${name}`).toBe(0);
        await shoot(page, `touch-${name}-options`);
        await tap(page, 'Done');
      }
      if (link) await page.keyboard.press('Escape');
    }

    await tap(page, 'Play');
    await tap(page, 'Start');
    await expect(page.locator('.touch')).toBeVisible();
    await page.waitForTimeout(500);
    await shoot(page, `touch-${name}-hud`);
    const parts = ['.standings', '.top-bar', '.zone-bar', '.tank-panel', '.weapon-bar', '.touch-fire', '.touch-jump', '.touch-reload', '.touch-pause'];
    const boxes = await Promise.all(parts.map(async (part) => ({ part, box: (await page.locator(part).boundingBox())! })));
    for (const { part, box: a } of boxes) {
      const label = `${part} on a ${name}`;
      expect(a.x, label).toBeGreaterThanOrEqual(0);
      expect(a.y, label).toBeGreaterThanOrEqual(0);
      expect(a.x + a.width, label).toBeLessThanOrEqual(size.width);
      expect(a.y + a.height, label).toBeLessThanOrEqual(size.height);
      for (const { part: other, box: b } of boxes) {
        const apart = part === other || a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
        expect(apart, `${part} and ${other} overlap on a ${name}`).toBe(true);
      }
    }

    // Upright: the match stops, and the player is asked to turn the device.
    await page.evaluate(() => (document.fullscreenElement ? document.exitFullscreen() : undefined));
    await page.setViewportSize({ width: size.height, height: size.width });
    await expect(page.locator('#turn')).toBeVisible();
    await expect(page.locator('.touch')).toBeHidden();
    await page.setViewportSize(size);
    await expect(page.locator('#turn')).toBeHidden();
    await expect(page.getByText('Take a break.')).toBeVisible();
    expect(problems).toEqual([]);
    await context.close();
  }
});

test('the controls can be chosen, and a mouse still works on a touch screen', async ({ browser }) => {
  const { context, page } = await open(browser, TABLET, 'mode=practice&bots=0');
  await tap(page, 'Settings');
  await page.locator('.chooser-card', { hasText: /^Mouse$/ }).tap();
  await expect(page.locator('html')).not.toHaveClass(/touch-layout/);
  await page.locator('.chooser-card', { hasText: 'Automatic' }).click();
  // A real mouse is used now.
  await page.mouse.click(5, 5);
  await expect(page.locator('html')).not.toHaveClass(/touch-layout/);
  await page.touchscreen.tap(5, 5);
  await expect(page.locator('html')).toHaveClass(/touch-layout/);
  await context.close();
});

test('phones and computers play together', async ({ browser }) => {
  test.slow();
  const phone = await open(browser, PHONE, '', true);
  const tablet = await open(browser, TABLET, '', true);
  await tap(phone.page, 'Play together');
  await tap(phone.page, 'New room');
  await expect(phone.page.locator('.room-code')).toHaveText(/^[A-Z]{6}$/);
  const code = (await phone.page.locator('.room-code').textContent())!;
  await tap(tablet.page, 'Play together');
  await tablet.page.getByLabel('Code of the room').fill(code);
  await tap(tablet.page, 'Join');
  await expect(phone.page.locator('.room-members li')).toHaveCount(2);
  await shoot(phone.page, 'touch-phone-room');
  await tap(phone.page, 'Start');
  const position = (page: Page) => page.evaluate(() => window.__game!.netWorld?.match.phase ?? 'none');
  for (const { page } of [phone, tablet]) {
    await expect.poll(() => position(page), { timeout: 60_000 }).toBe('running');
    await expect(page.locator('.touch')).toBeVisible();
  }
  const before = await state(phone.page);
  await phone.hand.down(1, 120, 260);
  await phone.hand.move(1, 120, 200);
  await expect
    .poll(async () => {
      const now = await state(phone.page);
      return Math.hypot(now.x - before.x, now.z - before.z);
    }, { timeout: 30_000 })
    .toBeGreaterThan(1.5);
  await phone.hand.up(1);
  // The server agrees with everything that the stick did.
  await phone.page.waitForTimeout(500);
  expect(await phone.page.evaluate(() => window.__game!.netWorld!.corrections.largest)).toBeLessThan(0.5);
  for (const { problems } of [phone, tablet]) expect(problems).toEqual([]);
});
