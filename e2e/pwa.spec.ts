import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { build, preview, type PreviewServer } from 'vite';
import { APP_ID, APP_NAME } from '../src/app';
import { beginWith, clickStart, shoot, watchProblems } from './helpers';

/**
 * Installing the game, and playing without a connection. The development
 * server has no service worker, so this builds the game and serves it on
 * localhost, where browsers allow one without HTTPS.
 */

const PORT = 4179;
const ORIGIN = `http://localhost:${PORT}`;

let folder = '';
let server: PreviewServer | null = null;

async function startServer(): Promise<void> {
  server = await preview({ build: { outDir: folder }, preview: { port: PORT, strictPort: true }, logLevel: 'error' });
}

async function stopServer(): Promise<void> {
  await server?.close();
  server = null;
}

async function change(file: string, from: string | RegExp, to: string): Promise<void> {
  const path = join(folder, file);
  const text = await readFile(path, 'utf8');
  expect(text).toMatch(from);
  await writeFile(path, text.replace(from, to));
}

const openGame = async (page: Page, query = ''): Promise<void> => {
  await page.goto(`${ORIGIN}/${query}`);
  await page.locator('body[data-ready]').waitFor({ timeout: 120_000 });
};

/** All files are stored once the worker is active. */
const workerReady = (page: Page) => page.evaluate(async () => void (await navigator.serviceWorker.ready));

const cacheNames = (page: Page) => page.evaluate(() => caches.keys());

test.beforeEach(async ({ page }) => {
  folder = await mkdtemp(join(tmpdir(), 'website-'));
  await build({ build: { outDir: folder, emptyOutDir: true }, mode: 'production', logLevel: 'error' });
  await startServer();
  await beginWith(page, { quality: 'low' });
});

test.afterEach(async () => {
  await stopServer();
  await rm(folder, { recursive: true, force: true });
});

test('playing alone works without a connection, on every map', async ({ page }) => {
  const problems = watchProblems(page);
  await openGame(page);
  await workerReady(page);
  expect(problems).toEqual([]);
  // Also requests to the game server now pass the worker.
  await openGame(page);
  await expect(page.locator('.profile-button')).toHaveText('Sign in');
  const files = await page.evaluate(async () => {
    const found: string[] = [];
    for (const name of await caches.keys()) {
      for (const { url } of await (await caches.open(name)).keys()) found.push(new URL(url).pathname);
    }
    return found;
  });
  expect(files).toContain('/');
  expect(files.filter((file) => file !== '/' && !file.startsWith('/assets/'))).toEqual([]);

  await stopServer();
  for (const map of ['playground', 'backyard', 'candy-world', 'water-park', 'toy-store', 'pirate-island', 'toy-castle', 'space-station']) {
    await openGame(page, `?map=${map}&bots=1`);
    await clickStart(page);
    await expect(page.locator('.crosshair')).toBeVisible({ timeout: 60_000 });
  }
});

test('a new version arrives by itself, and the old one is thrown away', async ({ page, context }) => {
  await openGame(page);
  await workerReady(page);
  const [old] = await cacheNames(page);
  await change('index.html', `<title>${APP_NAME}</title>`, '<title>Newer</title>');
  await change('sw.js', /const CACHE = .*;/, "const CACHE = PREFIX + 'newer';");

  // Nobody has to load twice for the new page.
  await openGame(page);
  await expect(page).toHaveTitle('Newer');
  await page.waitForFunction(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting));
  // The old files stay while a tab may need them.
  expect(await cacheNames(page)).toContain(old);

  // The browser may need a moment to retire the old worker. If a tab opens before that,
  // the new version waits until the game is closed the next time.
  await page.close();
  await expect(async () => {
    const next = await context.newPage();
    try {
      await openGame(next);
      expect(await cacheNames(next)).toEqual([`${APP_ID}-newer`]);
    } finally {
      await next.close();
    }
  }).toPass({ intervals: [2000], timeout: 90_000 });

  await stopServer();
  const offline = await context.newPage();
  await openGame(offline);
  await expect(offline).toHaveTitle('Newer');
});

test('the stored page is used if the website behind a proxy is down or too slow', async ({ page }) => {
  await openGame(page);
  await workerReady(page);
  await stopServer();
  const { createServer } = await import('node:http');
  let slow = false;
  const broken = createServer((_request, response) => {
    if (!slow) response.writeHead(502).end('Bad gateway');
  });
  await new Promise<void>((resolve) => broken.listen(PORT, 'localhost', resolve));
  try {
    await openGame(page);
    slow = true;
    await openGame(page);
  } finally {
    broken.closeAllConnections();
    await new Promise((resolve) => broken.close(resolve));
  }
});

test('the settings offer to install the game if the browser can', async ({ page }) => {
  await openGame(page);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const ask = page.getByRole('button', { name: 'Install the game' });
  // The browser here may or may not make an offer by itself, so begin after one was used up.
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await expect(ask).toBeHidden();
  await page.evaluate(() => {
    const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: async () => void (document.body.dataset.asked = 'true'),
    });
    window.dispatchEvent(offer);
  });
  await expect(ask).toBeVisible();
  await ask.scrollIntoViewIfNeeded();
  await shoot(page, 'install');
  await ask.click();
  await expect(page.locator('body')).toHaveAttribute('data-asked', 'true');
  await expect(ask).toBeHidden();
});

test('on iPhones and iPads the settings explain how to install the game', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: false }));
  await openGame(page);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByText('Add to Home Screen')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Install the game' })).toBeHidden();
  await page.getByText('Add to Home Screen').scrollIntoViewIfNeeded();
  await shoot(page, 'install-by-hand');
});
