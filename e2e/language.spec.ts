import { expect, test, type Page } from '@playwright/test';
import { beginWith, savedSettings, shoot, skipToEnd, watchProblems } from './helpers';

test.use({ locale: 'es-ES' });

const ready = (page: Page) => page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true, level: 1 });
const html = (page: Page) => page.locator('html');

test('the game follows the browser, and another language can be chosen', async ({ page }) => {
  const problems = watchProblems(page);
  await page.goto('/?mode=practice&bots=0');
  await ready(page);
  await expect(html(page)).toHaveAttribute('lang', 'es');
  await expect(page.locator('#game')).toHaveAttribute('aria-label', 'El mundo del juego');
  expect((await savedSettings(page)).language ?? null).toBeNull();
  await press(page, 'Ajustes');
  await expect(page.getByRole('radio', { name: 'Español' })).toBeChecked();
  await page.waitForTimeout(500);
  await shoot(page, 'spanish-settings');

  await page.locator('.chooser-card', { hasText: 'English' }).click();
  // The page is loaded again, and comes back to the same place.
  await expect(heading(page, 'Settings')).toBeVisible({ timeout: 60_000 });
  await expect(html(page)).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('radio', { name: 'English' })).toBeFocused();
  await ready(page);
  await page.reload();
  await ready(page);
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();

  await press(page, 'Settings');
  await page.locator('.chooser-card', { hasText: 'Español' }).click();
  await expect(heading(page, 'Ajustes')).toBeVisible({ timeout: 60_000 });
  expect((await savedSettings(page)).language).toBe('es');
  expect(problems).toEqual([]);
});

test('a whole match is in Spanish', async ({ page }) => {
  const problems = watchProblems(page);
  await beginWith(page, { quality: 'low' });
  await page.goto('/?mode=capture-the-flag&map=backyard');
  await ready(page);
  await shoot(page, 'spanish-home');
  for (const [link, title, name] of [
    ['Jugar', 'Elige un juego', 'play'], ['Jugar juntos', 'Jugar juntos', 'together'], ['Personaje', 'Tu personaje', 'character'],
    ['Armas', 'Armas', 'weapons'], ['Ayuda', 'Ayuda', 'help'],
  ] as const) {
    await press(page, link);
    await expect(heading(page, title)).toBeVisible();
    // The panel fades in.
    await page.waitForTimeout(500);
    await shoot(page, `spanish-${name}`);
    await page.keyboard.press('Escape');
  }
  await press(page, 'Jugar');
  await press(page, 'Empezar');
  await expect(page.locator('.crosshair')).toBeVisible();
  await expect(page.locator('.item-bar')).toContainText('En su base');
  await expect(page.locator('.standings')).toContainText('Equipo Azul');
  await expect(page.locator('.tank-name')).toHaveText('Pistola de agua');
  await shoot(page, 'spanish-hud');

  // The browser itself does this with Escape, but not in tests.
  await page.evaluate(() => document.exitPointerLock());
  await expect(heading(page, 'Pausa')).toBeVisible();
  // Changing the language would end the match.
  await press(page, 'Ajustes');
  await expect(page.getByRole('radio', { name: 'English' })).toBeHidden();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1500);
  await press(page, 'Seguir jugando');
  await expect(page.locator('.crosshair')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__game!.localWorld.match.phase), { timeout: 60_000 }).toBe('running');
  await skipToEnd(page);
  await expect(page.locator('[data-screen=results]')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('[data-screen=results]')).toContainText('Rivales que has empapado');
  await shoot(page, 'spanish-results');
  expect(problems).toEqual([]);
});
