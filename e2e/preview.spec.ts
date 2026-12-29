import { expect, test } from '@playwright/test';
import { STYLE_IDS } from '../src/style/VisualStyle';

for (const style of STYLE_IDS) {
  test(`renders the ${style} preview without console errors`, async ({ page }) => {
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text());
    });

    await page.goto(`/?preview&style=${style}`);
    await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
    await page.screenshot({ path: `docs/style-preview/${style}.png` });

    expect(problems).toEqual([]);
  });
}
