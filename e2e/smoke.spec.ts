import { expect, test, type Page } from '@playwright/test';
import { clickStart, placePlayer, shoot, skipToEnd, startGame, watchProblems, type View } from './helpers';

/** Reads the development-only hook. */
const read = (page: Page) =>
  page.evaluate(() => {
    const { state, localWorld: { player } } = window.__game!;
    return {
      phase: state.phase,
      movement: player.movement.state,
      position: { ...player.movement.position },
      yaw: player.camera.yaw,
      pitch: player.camera.pitch,
    };
  });

/** Close to the coloured tunnel wall. */
const SPRAY_VIEW: View = [6.5, 0.05, -7, 0, 2];

/** Without a graphics card the game runs in slow motion, so these need more than the usual five seconds. */
const SLOW = { timeout: 30_000 };

test('the soft toy style also works in the game', async ({ page }) => {
  const problems = watchProblems(page);
  await page.goto('/?mode=practice&style=toy');
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  await clickStart(page);
  await expect(page.locator('.crosshair')).toBeVisible();
  await expect(page.locator('.menu')).toBeHidden();
  await page.screenshot({ path: 'docs/screenshots/spawn-toy.png' });
  await placePlayer(page, SPRAY_VIEW);
  await page.mouse.down();
  await expect.poll(() => page.evaluate(() => window.__game!.current.particles.active.length)).toBeGreaterThan(20);
  await page.screenshot({ path: 'docs/screenshots/spray-toy.png' });
  await page.mouse.up();

  await placePlayer(page, [0, 0.05, 14, 0, -6]);
  await page.keyboard.press('Digit5');
  await page.waitForTimeout(500);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.evaluate(() => {
    const bot = window.__game!.localWorld.bots.bots[1]!;
    bot.movement.teleport({ x: -1.2, y: 0.05, z: 10.5 });
    bot.yaw = 180;
  });
  await page.waitForTimeout(150);
  await page.screenshot({ path: 'docs/screenshots/bubbles-toy.png' });
  await page.mouse.up();
  expect(problems).toEqual([]);
});

test('the playground can be explored', async ({ page }) => {
  const problems = watchProblems(page);
  const shot = (name: string) => page.screenshot({ path: `docs/screenshots/${name}.png` });

  await page.goto('/?mode=practice&bots=0');
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });

  const start = await read(page);
  expect(start.phase).toBe('menu');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(300);
  await page.keyboard.up('KeyW');
  expect((await read(page)).position).toEqual(start.position);

  await clickStart(page);
  await expect(page.locator('.crosshair')).toBeVisible();
  await expect.poll(async () => (await read(page)).phase).toBe('playing');
  await expect(page.locator('.menu')).toBeHidden();
  await expect.poll(async () => (await read(page)).movement).toBe('idle');
  await shot('spawn');

  await page.keyboard.down('KeyW');
  await expect.poll(async () => (await read(page)).position.z).toBeLessThan(start.position.z - 1);
  expect((await read(page)).movement).toBe('walking');
  await page.keyboard.up('KeyW');

  await page.keyboard.press('Space');
  await expect.poll(async () => (await read(page)).position.y, { intervals: [30] }).toBeGreaterThan(0.3);
  await expect.poll(async () => (await read(page)).movement).toBe('idle');

  const before = await read(page);
  await page.mouse.move(700, 300);
  await page.mouse.move(900, 200, { steps: 4 });
  await expect.poll(async () => (await read(page)).yaw).not.toBe(before.yaw);
  expect((await read(page)).pitch).not.toBe(before.pitch);

  // Views of the map, for checking by eye.
  const views = {
    tower: [6, 0.05, 8, 40, 5],
    'from-tower': [-0.5, 2.45, 0.5, -130, -8],
    west: [-3, 0.05, 9, 45, 0],
    north: [3, 0.05, -5, -10, 0],
    wall: [-13, 0.05, 12.2, 30, 0],
  } as const;
  for (const [name, view] of Object.entries(views)) {
    await placePlayer(page, view);
    await page.waitForTimeout(400);
    await shot(name);
  }

  await page.evaluate(() => window.__game!.localWorld.player.teleport({ x: 0, y: -50, z: 0 }));
  await expect.poll(async () => (await read(page)).position.z).toBeCloseTo(start.position.z, 1);

  // Playwright's Esc key does not reach the browser's own pointer lock handling.
  await page.evaluate(() => document.exitPointerLock());
  await expect.poll(async () => (await read(page)).phase).toBe('paused');
  await expect(page.getByRole('button', { name: 'Keep playing' })).toBeVisible();
  await shot('paused');

  expect(problems).toEqual([]);
});

test('the water gun sprays, empties and refills', async ({ page }) => {
  const problems = watchProblems(page);
  const water = () =>
    page.evaluate(() => {
      const { current: { particles }, localWorld: { weapons, projectiles } } = window.__game!;
      const { ammo, isReloading, config } = weapons.active;
      return {
        ammo,
        isReloading,
        capacity: config.ammoCapacity,
        projectiles: projectiles.active.length,
        particles: particles.active.length,
      };
    });

  await page.goto('/?mode=practice&bots=0');
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  await clickStart(page);
  await expect(page.locator('.crosshair')).toBeVisible();
  await page.waitForTimeout(500);
  const full = await water();
  expect(full.ammo, 'the click on Play must not fire').toBe(full.capacity);

  await placePlayer(page, SPRAY_VIEW);
  await page.mouse.down();
  await expect.poll(async () => (await water()).particles).toBeGreaterThan(20);
  expect((await water()).projectiles).toBeGreaterThan(0);
  await page.screenshot({ path: 'docs/screenshots/spray.png' });
  await placePlayer(page, [4, 0.05, 15, 12, 4]);
  await page.waitForTimeout(700);
  await page.screenshot({ path: 'docs/screenshots/spray-far.png' });
  await page.mouse.up();
  const used = await water();
  expect(used.ammo).toBeLessThan(full.ammo);

  await page.keyboard.press('KeyR');
  await expect(page.getByText('Refilling...')).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/refill.png' });
  await expect.poll(async () => (await water()).ammo, SLOW).toBe(full.capacity);

  // Pausing with the button held, then resuming, must not keep spraying.
  await page.mouse.down();
  await page.evaluate(() => document.exitPointerLock());
  await expect(page.getByRole('button', { name: 'Keep playing' })).toBeVisible();
  await expect(page.locator('.crosshair')).toBeHidden();
  await page.mouse.up();
  const paused = await water();
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Keep playing' }).click();
  await expect(page.locator('.crosshair')).toBeVisible();
  await page.waitForTimeout(500);
  expect((await water()).ammo).toBe(paused.ammo);

  expect(problems).toEqual([]);
});

test('targets go down, score points and come back', async ({ page }) => {
  const problems = watchProblems(page);
  const status = () =>
    page.evaluate(() => {
      const { targets, you } = window.__game!.localWorld;
      return { score: you.points, down: targets.targets.map((target) => target.isDown) };
    });

  // Counts the tones the running game asks for, since a test cannot listen.
  await page.addInitScript(() => {
    const create = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function (this: AudioContext) {
      if (this.state === 'running') document.body.dataset.tones = String(Number(document.body.dataset.tones ?? 0) + 1);
      return create.call(this);
    };
  });
  const tones = () => page.evaluate(() => Number(document.body.dataset.tones ?? 0));

  await page.goto('/?mode=practice&bots=0');
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  await clickStart(page);
  await expect(page.locator('.crosshair')).toBeVisible();
  await expect(page.locator('.score-value')).toHaveText('0');

  const { duck, balloon } = await page.evaluate(() => {
    const placements = window.__game!.localWorld.targets.targets.map(({ placement }) => placement);
    return {
      duck: placements.findIndex(({ kind, motion }) => kind === 'duck' && !motion),
      balloon: placements.findIndex(({ color, motion }) => color === 'toyBlue' && !motion),
    };
  });

  await placePlayer(page, [7.6, 0.15, 10.8, -40.6, -12]);
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'docs/screenshots/duck.png' });
  await page.mouse.down();
  await expect.poll(async () => (await status()).down[duck], { intervals: [50] }).toBe(true);
  await page.mouse.up();
  await expect(page.locator('.points-popup')).toHaveText('+2');
  await page.screenshot({ path: 'docs/screenshots/duck-down.png' });
  await expect(page.locator('.score-value')).toHaveText('2');
  expect(await tones()).toBeGreaterThan(0);
  await page.waitForTimeout(700);
  await page.screenshot({ path: 'docs/screenshots/duck-fallen.png' });

  await placePlayer(page, [-14, 0.05, 0, -90, 15]);
  await page.mouse.down();
  await expect.poll(async () => (await status()).down[balloon], { intervals: [50] }).toBe(true);
  await page.mouse.up();
  await page.screenshot({ path: 'docs/screenshots/balloon-pop.png' });
  await expect(page.locator('.score-value')).toHaveText('3');

  await expect.poll(async () => (await status()).down, { timeout: 20_000 }).not.toContain(true);
  expect((await status()).score).toBe(3);
  await expect(page.locator('.points-popup')).toHaveCount(0);

  await placePlayer(page, [4, 0.05, 15, 12, 2]);
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'docs/screenshots/targets.png' });

  await page.keyboard.press('KeyM');
  await expect(page.getByText('Sound off (M)')).toBeVisible();
  const beforeJump = await tones();
  await page.keyboard.press('Space');
  await page.waitForTimeout(500);
  expect(await tones(), 'muted').toBe(beforeJump);
  await page.evaluate(() => document.exitPointerLock());
  await page.getByRole('button', { name: 'Sound: off' }).click();
  await expect(page.getByRole('button', { name: 'Sound: on' })).toBeVisible();

  expect(problems).toEqual([]);
});

test('all weapons can be chosen and used', async ({ page }) => {
  const problems = watchProblems(page);
  const active = () =>
    page.evaluate(() => {
      const { config, ammo, isReloading } = window.__game!.localWorld.weapons.active;
      return { id: config.id, used: config.ammoCapacity - ammo, isReloading };
    });

  await page.goto('/?mode=practice&bots=0');
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  await clickStart(page);
  await expect(page.locator('.crosshair')).toBeVisible();

  const weapons = ['water-gun', 'water-balloon', 'slingshot', 'paint-blaster', 'bubble-gun', 'snowball-launcher', 'foam-dart-blaster', 'confetti-cannon'];
  for (const [i, id] of weapons.entries()) {
    await placePlayer(page, SPRAY_VIEW);
    await page.keyboard.press(`Digit${i + 1}`);
    await expect.poll(async () => (await active()).id).toBe(id);
    await expect(page.locator('.weapon-active .weapon-key')).toHaveText(String(i + 1));
    await page.waitForTimeout(700);
    await page.mouse.down();
    await page.waitForTimeout(1200);
    if (id === 'slingshot') await page.screenshot({ path: 'docs/screenshots/weapon-slingshot-pulled.png' });
    if (id === 'slingshot' || id === 'water-balloon') await page.mouse.up();
    await expect.poll(async () => (await active()).used).toBeGreaterThan(0);
    await page.screenshot({ path: `docs/screenshots/weapon-${id}.png` });
    await page.mouse.up();
  }

  await page.mouse.wheel(0, 100);
  await expect.poll(async () => (await active()).id).toBe('water-gun');

  // Close to the balloon-sized splash, then look at the paint left on the wall.
  await page.keyboard.press('Digit2');
  await page.waitForTimeout(700);
  await page.mouse.down();
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.__game!.current.particles.active.length), { intervals: [30] }).toBeGreaterThan(20);
  await page.screenshot({ path: 'docs/screenshots/balloon-splash.png' });

  expect(problems).toEqual([]);
});

test('paint has the colour of the pot in use, unless the pots do not show it', async ({ page }) => {
  await startGame(page, 'mode=practice&bots=0');
  await page.keyboard.press('Digit4');
  await page.waitForTimeout(700);
  /** Colours of the shots while the ammunition goes down from `ammo`. */
  const shoot = async (ammo: number) => {
    await page.evaluate((ammo) => window.__game!.localWorld.weapons.active.correct(ammo, 0), ammo);
    await page.evaluate(() => window.__game!.localWorld.projectiles.clear());
    await page.mouse.down();
    const colors = new Set<string>();
    const left = () => page.evaluate(() => {
      const { weapons, projectiles } = window.__game!.localWorld;
      return { ammo: weapons.active.ammo, colors: projectiles.active.map(({ color }) => color) };
    });
    await expect.poll(async () => {
      const now = await left();
      for (const color of now.colors) colors.add(color);
      return now.ammo;
    }, { intervals: [20], timeout: 30_000 }).toBeLessThanOrEqual(ammo - 7);
    await page.mouse.up();
    return [...colors];
  };
  expect(await shoot(30)).toEqual(['toyBlue']);
  expect(await shoot(20)).toEqual(['toyYellow']);
  expect(await shoot(10)).toEqual(['toyRed']);

  await page.evaluate(() => document.exitPointerLock());
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByLabel('Show what is left in weapons').uncheck();
  await page.getByRole('button', { name: 'Done' }).click();
  // Some browsers do not give the mouse away again at once.
  await expect(async () => {
    await page.getByRole('button', { name: 'Keep playing' }).click({ timeout: 1000 }).catch(() => {});
    await expect(page.locator('.crosshair')).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  expect((await shoot(30)).length).toBeGreaterThan(1);
});

for (const style of ['toy', 'cel']) {
  test(`every weapon refills in its own way (${style})`, async ({ page }, testInfo) => {
    test.slow();
    const problems = watchProblems(page);
    await page.goto(`/?mode=practice&bots=0&style=${style}`);
    await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
    await clickStart(page);
    await expect(page.locator('.crosshair')).toBeVisible();
    await placePlayer(page, SPRAY_VIEW);

    const weapons = ['water-gun', 'water-balloon', 'slingshot', 'paint-blaster', 'bubble-gun', 'snowball-launcher', 'foam-dart-blaster', 'confetti-cannon'];
    for (const [i, id] of weapons.entries()) {
      await page.keyboard.press(`Digit${i + 1}`);
      await page.waitForTimeout(700);
      const used = () =>
        page.evaluate(() => {
          const { ammo, charge, config } = window.__game!.localWorld.weapons.active;
          return config.ammoCapacity - ammo + charge;
        });
      await page.mouse.down();
      await expect.poll(used, { intervals: [20] }).toBeGreaterThan(0);
      await page.mouse.up();
      // A pulled slingshot shoots when it is released.
      await expect.poll(used, { intervals: [20] }).toBeGreaterThanOrEqual(1);
      await page.keyboard.press('KeyR');
      const reloading = () => page.evaluate(() => window.__game!.localWorld.weapons.active.isReloading);
      await expect.poll(reloading, { intervals: [20] }).toBe(true);
      // Stops the refill at some moments, because taking a picture is slow.
      for (const percent of [25, 45, 65]) {
        await page.evaluate((progress) => {
          const weapon = window.__game!.localWorld.weapons.active;
          const left = weapon.config.reloadDuration * (1 - progress);
          const { step } = weapon;
          weapon.step = () => 0;
          weapon.correct(weapon.ammo, left);
          (window as unknown as { resume: () => void }).resume = () => (weapon.step = step);
        }, percent / 100);
        await page.waitForTimeout(200);
        await page.screenshot({ path: testInfo.outputPath(`${id}-${percent}.png`) });
        await page.evaluate(() => (window as unknown as { resume: () => void }).resume());
      }
      await expect.poll(reloading, SLOW).toBe(false);
    }
    expect(problems).toEqual([]);
  });
}

for (const style of ['toy', 'cel']) {
  test(`weapons show how much liquid is left (${style})`, async ({ page }, testInfo) => {
    test.slow();
    const problems = watchProblems(page);
    await page.goto(`/?mode=practice&bots=0&style=${style}`);
    await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
    await clickStart(page);
    await expect(page.locator('.crosshair')).toBeVisible();
    await placePlayer(page, SPRAY_VIEW);

    /** Which shapes of the tanks in hand can be seen. */
    const tanks = () =>
      page.evaluate(() => {
        const inHand = window.__game!.current.camera.findByName('held-weapon')!;
        const clear = inHand.find((node) => node.name === 'clear' && (node as typeof inHand).enabled);
        return { clear: clear.length };
      });

    for (const [key, id, count] of [[1, 'water-gun', 1], [4, 'paint-blaster', 3], [5, 'bubble-gun', 1], [6, 'snowball-launcher', 1], [7, 'foam-dart-blaster', 4], [8, 'confetti-cannon', 1]] as const) {
      await page.keyboard.press(`Digit${key}`);
      await page.waitForTimeout(700);
      for (const percent of [100, 50, 10, 0]) {
        // An empty weapon would refill at once.
        await page.evaluate((share) => {
          const weapon = window.__game!.localWorld.weapons.active;
          weapon.step = () => 0;
          weapon.correct(Math.round(weapon.config.ammoCapacity * share), 0);
        }, percent / 100);
        await page.waitForTimeout(200);
        await page.screenshot({ path: testInfo.outputPath(`${id}-level-${percent}.png`) });
      }
      expect((await tanks()).clear).toBe(count);
      // Refilling from empty, stopped at some moments.
      for (const percent of [30, 60]) {
        await page.evaluate((progress) => {
          const weapon = window.__game!.localWorld.weapons.active;
          weapon.correct(0, weapon.config.reloadDuration * (1 - progress));
        }, percent / 100);
        await page.waitForTimeout(200);
        await page.screenshot({ path: testInfo.outputPath(`${id}-refill-${percent}.png`) });
      }
    }

    // The setting works during a match.
    await page.evaluate(() => document.exitPointerLock());
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByLabel('Show what is left in weapons').uncheck();
    expect((await tanks()).clear).toBe(0);
    await page.getByRole('button', { name: 'Done' }).click();
    await page.screenshot({ path: testInfo.outputPath('solid.png') });
    await page.reload();
    await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
    expect((await tanks()).clear).toBe(0);
    expect(problems).toEqual([]);
  });
}

for (const style of ['toy', 'cel']) {
  test(`slingshot and balloons show their balls (${style})`, async ({ page }, testInfo) => {
    const problems = watchProblems(page);
    await page.goto(`/?mode=practice&bots=0&style=${style}`);
    await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
    await clickStart(page);
    await expect(page.locator('.crosshair')).toBeVisible();
    await placePlayer(page, SPRAY_VIEW);

    // The slingshot: spare balls, the band at half and full pull, right after a shot, and a refill from empty.
    const slingshot = [
      ['full', 12, 0, 9, 0], ['balls-6', 6, 0, 9, 0], ['last', 1, 0, 9, 0], ['half-pull', 9, 0.5, 9, 0], ['full-pull', 9, 1, 9, 0],
      ['snap', 9, 0, 0.08, 0], ['empty', 0, 0, 9, 0.05], ['refill-30', 0, 0, 9, 0.3], ['refill-60', 0, 0, 9, 0.6],
    ] as const;
    // Balloons: the bunch, a throw, and a refill from empty.
    const balloon = [
      ['4', 4, 0, 9, 0], ['3', 3, 0, 9, 0], ['1', 1, 0, 9, 0], ['thrown-05', 3, 0, 0.05, 0], ['thrown-20', 3, 0, 0.2, 0],
      ['thrown-40', 3, 0, 0.4, 0], ['refill-30', 0, 0, 9, 0.3], ['refill-60', 0, 0, 9, 0.6], ['refill-85', 0, 0, 9, 0.85],
    ] as const;
    const moments = [
      ...slingshot.map((moment) => ['3', 'slingshot', ...moment] as const),
      ...balloon.map((moment) => ['2', 'water-balloon', ...moment] as const),
    ];
    let inHand = '';
    for (const [key, id, name, ammo, charge, sinceShot, progress] of moments) {
      if (key !== inHand) {
        await page.keyboard.press(`Digit${key}`);
        await page.waitForTimeout(700);
        inHand = key;
      }
      await page.evaluate(
        ([ammo, charge, sinceShot, progress]) => {
          const { weapons } = window.__game!.localWorld;
          const { active } = weapons;
          active.step = () => 0;
          active.correct(ammo, progress ? active.config.reloadDuration * (1 - progress) : 0);
          Object.defineProperty(active, 'charge', { value: charge, configurable: true });
          Object.defineProperty(weapons, 'sinceShot', { value: sinceShot, configurable: true });
        },
        [ammo, charge, sinceShot, progress] as const,
      );
      await page.waitForTimeout(200);
      await page.screenshot({ path: testInfo.outputPath(`${id}-${name}.png`) });
    }

    // Without the spare ones.
    const spares = () => page.evaluate(() => window.__game!.current.camera.find((node) => node.name === 'spares' && (node as { enabled?: boolean }).enabled === true).length);
    expect(await spares()).toBe(1);
    await page.evaluate(() => document.exitPointerLock());
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByLabel('Show what is left in weapons').uncheck();
    expect(await spares()).toBe(0);
    await page.getByRole('button', { name: 'Done' }).click();
    await page.screenshot({ path: testInfo.outputPath('without-spares.png') });
    expect(problems).toEqual([]);
  });
}

test('bots warn, spray and can be soaked', async ({ page }) => {
  const problems = watchProblems(page);
  await page.goto('/?mode=practice');
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  await clickStart(page);
  await expect(page.locator('.crosshair')).toBeVisible();

  // Holds a bot in front of the player, as if they had met.
  const meet = (distance: number) =>
    page.evaluate((distance) => {
      const { bots, player } = window.__game!.localWorld;
      const bot = bots.bots[0]!;
      const { x, z } = player.movement.position;
      bot.movement.teleport({ x, y: 0.05, z: z - distance });
      bot.yaw = 180;
      player.camera.set(0, -6);
    }, distance);
  const bot = () =>
    page.evaluate(() => {
      const { phase, soaked } = window.__game!.localWorld.bots.bots[0]!;
      return { phase, soaked, score: window.__game!.localWorld.you.points };
    });

  await placePlayer(page, [0, 0.05, 14, 0, -6]);
  await meet(4);
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'docs/screenshots/bot.png' });

  await expect
    .poll(
      async () => {
        const attacking = await page.evaluate(() => window.__game!.localWorld.bots.bots.some((bot) => bot.isAttacking));
        // Keeps one in view, instead of waiting for it to come by.
        if (!attacking) await meet(5);
        return attacking;
      },
      { timeout: 90_000 },
    )
    .toBe(true);
  // Brings the bot that is about to spray closer, to see its warning sign.
  await page.evaluate(() => {
    const { bots, player } = window.__game!.localWorld;
    const bot = bots.bots.find((bot) => bot.isAttacking);
    const { x, z } = player.movement.position;
    bot?.movement.teleport({ x: x + 0.6, y: 0.05, z: z - 3 });
  });
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'docs/screenshots/bot-warning.png' });
  await expect
    .poll(() => page.evaluate(() => window.__game!.localWorld.wetness.level), { timeout: 60_000, intervals: [50] })
    .toBeGreaterThan(0.1);
  await page.screenshot({ path: 'docs/screenshots/player-wet.png' });

  await page.keyboard.press('Digit4');
  await page.mouse.down();
  await expect
    .poll(async () => {
      await meet(3.5);
      return (await bot()).soaked;
    }, SLOW)
    .toBeGreaterThan(0.3);
  await page.screenshot({ path: 'docs/screenshots/bot-paint.png' });
  await expect
    .poll(async () => {
      const now = await bot();
      if (now.phase !== 'tagged') await meet(3.5);
      return now.score;
    }, SLOW)
    .toBeGreaterThanOrEqual(3);
  await page.mouse.up();
  await expect(page.getByText('You soaked Bubbles!')).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/bot-soaked.png' });
  expect(problems).toEqual([]);
});

test('a match ends with results and can be played again', async ({ page }) => {
  const problems = watchProblems(page);
  await page.goto('/?mode=practice&bots=0&minutes=0.2');
  await page.locator('body[data-ready]').waitFor({ timeout: 60_000 });
  await clickStart(page);
  await expect(page.locator('.crosshair')).toBeVisible();
  await expect(page.locator('.timer-value')).toHaveText(/^0:(1[0-2]|0\d)$/);

  await placePlayer(page, [7.6, 0.15, 10.8, -40.6, -12]);
  await page.mouse.down();
  await expect(page.locator('.score-value')).toHaveText('2');
  // The duck comes back, so more points may follow.
  // Keeps the button down through the end of the match.
  await skipToEnd(page);
  await expect(page.getByRole('heading', { name: "Time's up!" })).toBeVisible({ timeout: 60_000 });
  await page.mouse.up();
  const { points } = await page.evaluate(() => ({ points: window.__game!.localWorld.you.points }));
  expect(points).toBeGreaterThanOrEqual(2);
  await expect(page.locator('.results-list')).toContainText(`Score${points}`);
  await page.screenshot({ path: 'docs/screenshots/results.png' });

  await page.getByRole('button', { name: 'Play again' }).click();
  await expect(page.locator('.crosshair')).toBeVisible();
  await expect(page.locator('.score-value')).toHaveText('0');
  await expect(page.locator('.timer-value')).toHaveText(/^0:1\d$/);

  // Starting again from the pause screen.
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.exitPointerLock());
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  const paused = await page.evaluate(() => window.__game!.localWorld.match.secondsLeft);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.__game!.localWorld.match.secondsLeft)).toBe(paused);
  await page.getByRole('button', { name: 'Start again' }).click();
  await expect(page.locator('.crosshair')).toBeVisible();
  expect(await page.evaluate(() => window.__game!.localWorld.match.secondsLeft)).toBeGreaterThanOrEqual(paused);
  expect(problems).toEqual([]);
});

for (const style of ['toy', 'cel']) {
  test(`foam darts fly tip first, bounce off and lie on the ground (${style})`, async ({ page }) => {
    const problems = watchProblems(page);
    await startGame(page, `mode=practice&bots=0&style=${style}`);
    await placePlayer(page, SPRAY_VIEW);
    await page.keyboard.press('Digit7');
    await page.waitForTimeout(700);
    // Three darts that hardly move, right in front of the camera.
    await page.evaluate(async () => {
      const path = '/src/weapons/weapons/FoamDartBlaster.ts';
      const { FOAM_DART_BLASTER } = (await import(/* @vite-ignore */ path)) as typeof import('../src/weapons/weapons/FoamDartBlaster');
      const { current, localWorld } = window.__game!;
      const { forward, right, up } = current.camera;
      const eye = current.camera.getPosition();
      const still = { ...FOAM_DART_BLASTER, projectileGravity: 0, projectileLifetime: 1000 };
      [[0, 1], [0.7, 0.7], [-0.8, 0.5]].forEach(([ahead, aside], i) => {
        const at = (axis: 'x' | 'y' | 'z') => eye[axis] + forward[axis] * 1.2 + right[axis] * 0.1 + up[axis] * (0.3 - i * 0.2);
        const along = (axis: 'x' | 'y' | 'z') => (forward[axis] * ahead! + right[axis] * aside!) * 1e-4;
        localWorld.projectiles.launch(still, { x: at('x'), y: at('y'), z: at('z') }, { x: along('x'), y: along('y'), z: along('z') }, 'toyBlue', { id: 'you', side: 'you' } as never, 1);
      });
    });
    await expect.poll(() => page.evaluate(() => window.__game!.localWorld.projectiles.active[0]?.age ?? 0), { timeout: 30_000 }).toBeGreaterThan(0.2);
    await page.waitForTimeout(500);
    await shoot(page, `dart-flying-${style}`);
    await page.evaluate(() => window.__game!.localWorld.projectiles.clear());

    const fallen = () => page.evaluate(() => window.__game!.current.fallen.active.filter(({ resting }) => resting).length);
    for (let i = 0; i < 4; i++) {
      await page.mouse.down();
      await page.waitForTimeout(150);
      await page.mouse.up();
      await page.waitForTimeout(250);
    }
    await expect.poll(fallen, { timeout: 30_000, intervals: [50] }).toBeGreaterThan(1);
    await page.evaluate(() => {
      // Stay for the picture.
      for (const dart of window.__game!.current.fallen.active) dart.lifetime = 1000;
    });
    await placePlayer(page, [SPRAY_VIEW[0], SPRAY_VIEW[1], SPRAY_VIEW[2], SPRAY_VIEW[3], -28]);
    await page.waitForTimeout(1500);
    await shoot(page, `dart-fallen-${style}`);
    expect(problems).toEqual([]);
  });
}
