import { expect, type BrowserContext, type Page } from '@playwright/test';
import { APP_ID } from '../src/app';
import type { AccountInfo, ApiCalls, ApiPath } from '../src/net/accounts';

export type View = readonly [x: number, y: number, z: number, yaw: number, pitch: number];

export const placePlayer = (page: Page, view: View) =>
  page.evaluate(([x, y, z, yaw, pitch]) => {
    const { player } = window.__game!.localWorld;
    player.teleport({ x, y, z });
    player.camera.set(yaw, pitch);
  }, view);

const SETTINGS_KEY = `${APP_ID}-settings`;

/** Settings that the browser has from the start. Changes during the test stay, also when the page is loaded again. */
export const beginWith = (page: Page, settings: Record<string, unknown>) =>
  page.addInitScript(([key, text]) => {
    if (!localStorage.getItem(key!)) localStorage.setItem(key!, text!);
  }, [SETTINGS_KEY, JSON.stringify(settings)]);

export const savedSettings = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}'), SETTINGS_KEY);

/** Collects console errors and warnings. */
export function watchProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text());
  });
  return problems;
}

export const shoot = (page: Page, name: string) => page.screenshot({ path: `docs/screenshots/${name}.png` });

/** From the main menu into the chosen game. */
export async function clickStart(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
}

/** Opens the game and starts a match. */
export async function startGame(page: Page, query: string): Promise<void> {
  await page.goto(`/?${query}`);
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  await clickStart(page);
  await expect(page.locator('.crosshair')).toBeVisible();
}

export const matchPhase = (page: Page) => page.evaluate(() => window.__game!.localWorld.match.phase);

/** Leaves only the last seconds of a match. Without a graphics card, matches run in slow motion. */
export const skipToEnd = (page: Page) =>
  page.evaluate(() => {
    const { match } = window.__game!.localWorld;
    match.step(Math.max(0, match.secondsLeft - 3));
  });

export const PASSWORD = 'splash splash';
export const PIN = '2468';
/** What a test changes the PIN to. Known here, so that a failed test can still delete its account. */
export const NEW_PIN = '1357';

/** Asks the server about accounts, with the cookie of this browser. */
export async function api<P extends ApiPath>(context: BrowserContext, path: P, data: ApiCalls[P][0]): Promise<ApiCalls[P][1]> {
  const origin = new URL(process.env.BASE_URL ?? 'http://localhost:5173').origin;
  const address = `${origin}/multiplayer/api${path}`;
  const answer = data === null ? await context.request.get(address) : await context.request.post(address, { data, headers: { origin } });
  if (!answer.ok()) throw new Error(`${path}: ${answer.status()} ${await answer.text()}`);
  return (await answer.json()) as ApiCalls[P][1];
}

let count = 0;
export const newUser = (): string => `e2e_${Date.now().toString(36)}_${count++}`;

/** Creates an account without the screens. Opening the page afterwards shows its only profile. */
export async function signUp(context: BrowserContext, animal = 0): Promise<AccountInfo> {
  const look = { costume: 'astronaut', color: 'toyRed', hat: 'costume', backpack: 'costume', extra: 'none' } as const;
  const { account } = await api(context, '/sign-up', { kind: 'family', user: newUser(), password: PASSWORD, pin: PIN, name: [0, animal], look });
  return account;
}

/** Tests must not leave accounts in the database of the developer. */
export async function deleteAccount(context: BrowserContext): Promise<void> {
  const { account } = await api(context, '/me', null);
  if (!account) return;
  const remove = (secret: string) => api(context, '/delete-account', { secret });
  if (!account.hasPin) await remove(PASSWORD);
  else await remove(PIN).catch(() => remove(NEW_PIN));
}

/** Deletes the accounts of all these windows and closes them, also if one of them fails. */
export async function closeWindows(windows: BrowserContext[]): Promise<void> {
  const done = await Promise.allSettled(
    windows.splice(0).map(async (context) => {
      try {
        await deleteAccount(context);
      } finally {
        await context.close();
      }
    }),
  );
  const failed = done.find((one) => one.status === 'rejected');
  if (failed) throw failed.reason;
}
