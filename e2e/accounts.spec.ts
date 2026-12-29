import { expect, test, type Page } from '@playwright/test';
import { api, beginWith, clickStart, deleteAccount, NEW_PIN, newUser, PASSWORD, PIN, shoot, signUp, skipToEnd, watchProblems } from './helpers';

test.beforeEach(async ({ page }) => {
  page.setDefaultTimeout(30_000);
  await beginWith(page, { quality: 'low' });
});
test.afterEach(({ context }) => deleteAccount(context));

const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const panel = (page: Page) => page.locator('[data-screen=account]');
const chip = (page: Page) => page.locator('.profile-button');
const card = (page: Page, name: string) => page.locator('.chooser-card:visible', { hasText: name });

async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`/?${query}`);
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  await expect(chip(page)).toBeVisible();
}

/** Everything is visible without scrolling, also in a small window. */
async function expectFits(page: Page, name: string): Promise<void> {
  await shoot(page, `account-${name}`);
  for (const [width, height] of [[1024, 768], [1280, 600], [2560, 1080], [1280, 720]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(150);
    const hidden = await panel(page).evaluate((node) =>
      Math.max(node.scrollHeight - node.clientHeight, node.scrollWidth - node.clientWidth),
    );
    expect(hidden, `${name} at ${width}x${height} needs scrolling`).toBeLessThanOrEqual(1);
  }
}

test('a family signs up, sets limits and shares the account', async ({ page }) => {
  test.slow();
  const problems = watchProblems(page);
  const user = newUser();
  await open(page);

  await chip(page).click();
  await click(page, 'New account');
  await page.getByLabel('Made-up user name').fill(user);
  await page.getByLabel(/^Password/).fill(PASSWORD);
  await page.getByLabel(/^PIN for the parents/).fill('24 68');
  await expectFits(page, 'sign-up');
  await click(page, 'Create account');
  const code = page.locator('.recovery-code');
  await expect(code).toHaveText(/^\w{4}(-\w{4}){3}$/);
  const recoveryCode = (await code.textContent())!;
  // Not by accident.
  await page.keyboard.press('Escape');
  await expect(code).toBeVisible();
  await click(page, 'I have written it down');
  await expect(panel(page).getByText('Level 1', { exact: true })).toBeVisible();
  await expect(page.locator('.sticker')).toHaveCount(12);
  await expectFits(page, 'progress');

  // The parents' area.
  await click(page, 'Parents');
  await page.getByRole('textbox', { name: 'PIN', exact: true }).fill('1111');
  await click(page, 'Open');
  await expect(page.getByText('This PIN is wrong.')).toBeVisible();
  await page.getByRole('textbox', { name: 'PIN', exact: true }).fill(PIN);
  await click(page, 'Open');
  await click(page, 'New player');
  await click(page, 'Yes');
  await expect(card(page, 'Ask for the PIN').getByRole('radio')).toBeChecked();
  await card(page, 'Never').click();
  await card(page, '30 min').click();
  await expect
    .poll(async () => (await api(page.context(), '/me', null)).account!.profiles[1])
    .toMatchObject({ together: 'never', dailyMinutes: 30, secondsLeft: 1800 });
  await expectFits(page, 'parents');
  await click(page, 'Done');

  // Another child plays.
  await click(page, 'Somebody else');
  await expect(page.locator('.player')).toHaveCount(2);
  await expectFits(page, 'players');
  await page.locator('.player').nth(1).click();
  await click(page, 'Play together');
  await expect(page.getByText('Playing together is switched off for you.')).toBeVisible();
  await page.keyboard.press('Escape');
  const name = await chip(page).textContent();
  await page.reload();
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  await expect(chip(page)).toHaveText(name!);

  // Out, and back in without the password.
  await chip(page).click();
  await click(page, 'Sign out');
  await expect(chip(page)).toHaveText('Sign in');
  await chip(page).click();
  await expectFits(page, 'sign-in');
  await click(page, 'Forgot the password?');
  await page.getByLabel('User name').fill(user);
  await page.getByLabel('Recovery code').fill(recoveryCode.toLowerCase());
  await page.getByLabel('New password').fill(PASSWORD);
  await expectFits(page, 'recover');
  await click(page, 'Save');
  await expect(code).not.toHaveText(recoveryCode);
  await click(page, 'I have written it down');
  await expect(page.getByRole('heading', { name: 'Who is playing?' })).toBeVisible();

  // Another password, which also means another recovery code.
  await click(page, 'Parents');
  await page.getByRole('textbox', { name: 'PIN', exact: true }).fill(PIN);
  await click(page, 'Open');
  await click(page, 'Change the password');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('New password').fill(PASSWORD);
  await expectFits(page, 'password');
  await click(page, 'Save');
  await expect(code).toHaveText(/^\w{4}(-\w{4}){3}$/);
  await click(page, 'I have written it down');

  // A new PIN, which counts at once for what comes next.
  await click(page, 'Parents');
  await page.getByRole('textbox', { name: 'PIN', exact: true }).fill(PIN);
  await click(page, 'Open');
  await click(page, 'Change the PIN');
  await page.getByRole('textbox', { name: /^New PIN/ }).fill(NEW_PIN);
  await click(page, 'Save');
  await expect(page.getByRole('heading', { name: 'For parents' })).toBeVisible();
  // Signing out would get around the limits, unless the server forbids it.
  await expect(page.getByText('Signed out, anybody can still play')).toBeVisible();
  await api(page.context(), '/check-pin', { pin: NEW_PIN });

  // What is deleted is the player who was chosen.
  const profiles = async () => (await api(page.context(), '/me', null)).account!.profiles.map(({ id }) => id);
  const [first, second] = await profiles();
  const chooseSecond = () => page.locator('label:has(input[name=managed])').nth(1).click();
  await chooseSecond();
  const reset = page.waitForRequest('**/api/profile/reset');
  await click(page, 'Delete progress');
  await click(page, 'Yes');
  expect((await reset).postDataJSON()).toEqual({ profile: second, secret: NEW_PIN });
  await chooseSecond();
  await click(page, 'Delete player');
  await click(page, 'Yes');
  await expect.poll(profiles).toEqual([first]);

  // Everything is gone after deleting the account.
  await click(page, 'Delete account');
  await shoot(page, 'account-delete');
  await click(page, 'Yes');
  await expect(chip(page)).toHaveText('Sign in');
  // The wrong PIN is an answer of the server that browsers write into the console.
  expect(problems.filter((text) => !text.includes('403'))).toEqual([]);
});

test('two limits chosen quickly are both saved, and a failure is shown', async ({ page }) => {
  await open(page);
  await signUp(page.context());
  await open(page);
  await chip(page).click();
  await click(page, 'Parents');
  await page.getByRole('textbox', { name: 'PIN', exact: true }).fill(PIN);
  await click(page, 'Open');
  const limits = async () => (await api(page.context(), '/me', null)).account!.profiles[0];

  // The server is slow, so the second choice is made before the first answer.
  await page.route('**/profile/limits', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue();
  });
  await card(page, 'Never').click();
  await card(page, '30 min').click();
  await expect.poll(limits).toMatchObject({ together: 'never', dailyMinutes: 30 });
  await expect(card(page, 'Never').getByRole('radio')).toBeChecked();
  await expect(card(page, '30 min').getByRole('radio')).toBeChecked();

  // The first of two is lost: the message stays, and the screen shows what is really stored.
  await page.unroute('**/profile/limits');
  await page.route('**/profile/limits', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.abort();
  }, { times: 1 });
  await card(page, 'Ask for the PIN').click();
  await card(page, '60 min').click();
  await expect.poll(limits).toMatchObject({ together: 'never', dailyMinutes: 60 });
  await expect(page.getByText('Not saved:')).toBeVisible();
  await expect(card(page, 'Never').getByRole('radio')).toBeChecked();
  await expect(card(page, '60 min').getByRole('radio')).toBeChecked();
});

test('one person signs up without a PIN', async ({ page }) => {
  const problems = watchProblems(page);
  await open(page);
  await chip(page).click();
  await click(page, 'New account');
  const pin = page.getByLabel(/^PIN for the parents/);
  await expect(pin).toBeVisible();
  await card(page, 'One person, no PIN').click();
  await expect(pin).toBeHidden();
  await page.getByLabel('Made-up user name').fill(newUser());
  await page.getByLabel(/^Password/).fill(PASSWORD);
  await expectFits(page, 'sign-up-regular');
  await click(page, 'Create account');
  await click(page, 'I have written it down');
  await expect(page.getByRole('heading', { name: 'Your account' })).toBeVisible();
  await click(page, 'Manage');
  await expect(page.getByRole('button', { name: 'Delete progress' })).toBeVisible();
  for (const name of ['New player', 'Change the PIN']) await expect(page.getByRole('button', { name })).toBeHidden();
  await click(page, 'Done');
  await click(page, 'Back');
  await click(page, 'Play together');
  await expect(page.getByRole('button', { name: 'New room' })).toBeVisible();
  await expect(page.getByText('A parent types the PIN:')).toBeHidden();
  expect(problems).toEqual([]);
});

test('playing brings points, and things to wear', async ({ page, context }) => {
  test.slow();
  const problems = watchProblems(page);
  const { profiles } = await signUp(context, 3);
  await open(page, 'mode=practice&bots=0&minutes=3');
  await click(page, 'Character');
  // As the server is set up, everything can be chosen.
  await expect(card(page, 'Beanie').getByRole('radio')).toBeEnabled();
  await click(page, 'Done');
  // Nobody can type a name.
  await chip(page).click();
  await expect(page.getByRole('button', { name: 'Another name' })).toBeVisible();
  await expect(page.getByLabel('Your own name').filter({ visible: true })).toHaveCount(0);
  // The page is told that things are locked. What the server does then has unit tests.
  await page.route('**/api/config', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...((await response.json()) as object), lockItems: true, customNames: false } });
  });
  await page.reload();
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  await expect(chip(page)).toHaveText('Happy Penguin · Level 1');
  await click(page, 'Character');
  await expect(card(page, 'Beanie').getByRole('radio')).toBeDisabled();
  // Forced, because the test tool waits for locked things to open.
  await card(page, 'Beanie').click({ force: true });
  await expect(page.getByText('Beanie: Reach level 2')).toBeVisible();
  await page.waitForTimeout(400);
  await shoot(page, 'character-locked');
  await click(page, 'Done');

  await clickStart(page);
  await expect(page.locator('.crosshair')).toBeVisible();
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    window.__game!.world.you.targets = 9999;
  });
  await skipToEnd(page);
  await expect(page.locator('.reward')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.reward-points')).toHaveText(/^\+[1-9]\d* points$/);
  await shoot(page, 'results-reward');
  // The server does not believe that anybody can splash 9999 balloons in a few seconds.
  const [stored] = (await api(context, '/me', null)).account!.profiles;
  expect(stored!.progress.targets).toBeGreaterThan(0);
  expect(stored!.progress.targets).toBeLessThan(200);
  await page.waitForTimeout(1100);
  await click(page, 'Main menu');

  // With enough points, new things can be worn. They are still there after loading the page again.
  await page.route(/api\/(me|profile\/change)$/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { account: { profiles: Array<{ progress: { xp: number } }> } };
    body.account.profiles[0]!.progress.xp = 3000;
    await route.fulfill({ response, json: body });
  });
  await page.reload();
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  await expect(chip(page)).toContainText('Level 8');
  await click(page, 'Character');
  const looks = [
    ['Beanie', 'Kite', 'Glasses'],
    ['Headphones', 'Rocket', 'Scarf'],
    ['Wizard hat', 'Turtle shell', 'None'],
  ];
  for (const [i, look] of looks.entries()) {
    for (const [j, name] of look.entries()) {
      const chooser = page.locator('[data-screen=character] fieldset').nth(j + 2);
      await chooser.locator('.chooser-card', { hasText: name }).click();
    }
    await page.waitForTimeout(500);
    await shoot(page, `character-new-${i + 1}`);
  }
  await expect
    .poll(async () => (await api(context, '/me', null)).account!.profiles[0]!.look, { timeout: 10_000 })
    .toMatchObject({ hat: 'wizard', backpack: 'shell', extra: 'none' });
  expect(profiles).toHaveLength(1);
  expect(problems).toEqual([]);
});

test('without an account, a strict server asks for one', async ({ page, context }) => {
  await signUp(context, 6);
  const { account } = await api(context, '/me', null);
  await context.clearCookies();
  await page.route('**/api/config', (route) =>
    route.fulfill({ json: { accounts: ['family'], signup: 'closed', guests: 'none', parentalControls: true, progression: true, lockItems: true, customNames: false } }),
  );
  await open(page, 'bots=0');
  await click(page, 'Play together');
  await expect(page.getByText('Sign in to play together with others.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'New room' })).toBeHidden();
  await page.keyboard.press('Escape');
  await click(page, 'Practice');
  await expect(page.getByText('Please sign in to play.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'New account' })).toBeHidden();
  await page.getByLabel('User name').fill(account!.user.toUpperCase());
  await page.getByLabel('Password').fill(PASSWORD);
  await page.keyboard.press('Enter');
  await expect(page.getByText('Your progress')).toBeVisible();
  await expect(page.locator('.menu-notice')).toBeEmpty();
  await click(page, 'Back');
  await click(page, 'Practice');
  await expect(page.locator('.crosshair')).toBeVisible();
});

test('the playing time ends, but not in the middle of a match', async ({ page, context }) => {
  test.slow();
  const { profiles } = await signUp(context, 5);
  const profile = profiles[0]!.id;
  await api(context, '/profile/limits', { profile, together: 'always', dailyMinutes: 15, pin: PIN });
  // As if the child had played for a while already.
  let secondsLeft = 302;
  await page.route('**/api/me', async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { account: { profiles: Array<{ secondsLeft: number }> } };
    body.account.profiles[0]!.secondsLeft = secondsLeft;
    await route.fulfill({ response, json: body });
  });
  await page.route('**/api/solo/*', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...((await response.json()) as object), secondsLeft } });
  });
  await open(page, 'mode=practice&bots=0&minutes=3');
  await clickStart(page);
  await expect(page.getByText('You can play 5 more minutes today.')).toBeVisible({ timeout: 30_000 });
  secondsLeft = 0;
  await page.evaluate(() => document.exitPointerLock());
  await expect(page.getByRole('button', { name: 'Keep playing' })).toBeVisible();
  await page.waitForTimeout(1300);
  await click(page, 'Keep playing');
  await expect(page.locator('.crosshair')).toBeVisible();
  await skipToEnd(page);
  await expect(page.locator('.reward')).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(1100);
  await click(page, 'Play again');
  await expect(page.locator('.menu-notice')).toContainText('That was all the playing time for today.');
  await expect(page.locator('.crosshair')).toBeHidden();
});

test('a page opened without the server learns the limits when it answers again', async ({ page, context }) => {
  const { profiles } = await signUp(context);
  await api(context, '/profile/limits', { profile: profiles[0]!.id, together: 'never', dailyMinutes: null, pin: PIN });
  await page.route('**/multiplayer/**', (route) => route.abort());
  await page.goto('/');
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  await expect(chip(page)).toBeHidden();
  await page.unroute('**/multiplayer/**');

  await click(page, 'Play together');
  await expect(page.getByText('Playing together is switched off for you.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'New room', exact: true })).toBeHidden();
  await expect(chip(page)).toBeAttached();
});

test('the recovery code is not lost if the server takes its time', async ({ page }) => {
  await open(page);
  let answer = (): void => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route('**/api/sign-up', async (route) => {
    await held;
    await route.continue();
  });
  await chip(page).click();
  await click(page, 'New account');
  await page.getByLabel('Made-up user name').fill(newUser());
  await page.getByLabel(/^Password/).fill(PASSWORD);
  await page.getByLabel(/^PIN for the parents/).fill(PIN);
  await click(page, 'Create account');

  // Not while waiting.
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeVisible();
  // But somebody can still click their way out.
  await panel(page).getByRole('button', { name: 'Back', exact: true }).click();
  await panel(page).getByRole('button', { name: 'Back', exact: true }).click();
  await expect(panel(page)).toBeHidden();
  const created = page.waitForResponse('**/api/sign-up');
  answer();
  await created;

  await chip(page).click();
  await expect(page.locator('.recovery-code')).toHaveText(/^\w{4}(-\w{4}){3}$/);
  await click(page, 'I have written it down');
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
});

test('a late answer about the account does not restart a running match', async ({ page, context }) => {
  await signUp(context);
  let answer = (): void => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route('**/api/me', async (route) => {
    await held;
    const response = await route.fetch();
    const body = (await response.json()) as { account: { profiles: Array<{ look: { color: string } }> } };
    // Another colour than the one on the screen, which needs the match to be built again.
    body.account.profiles[0]!.look.color = 'toyGreen';
    await route.fulfill({ response, json: body });
  });
  await page.goto('/?bots=0');
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  await click(page, 'Practice');
  await expect(page.locator('.crosshair')).toBeVisible();
  const world = await page.evaluateHandle(() => window.__game!.world);
  const answered = page.waitForResponse('**/api/me');
  answer();
  await answered;
  await page.waitForTimeout(1500);
  expect(await world.evaluate((before) => before === window.__game!.world)).toBe(true);
});
