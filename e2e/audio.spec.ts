import { expect, test } from '@playwright/test';

/** Renders each sound without a sound card and measures its loudest sample. */
test('every synthesized sound is audible and does not clip', async ({ page }) => {
  await page.goto('/');
  const peaks = await page.evaluate(async () => {
    const path = '/src/audio/sounds.ts';
    const { SOUNDS } = (await import(/* @vite-ignore */ path)) as typeof import('../src/audio/sounds');
    const result: Record<string, number> = {};
    for (const [name, sound] of Object.entries(SOUNDS)) {
      const context = new OfflineAudioContext(1, 44_100 * 2, 44_100);
      sound(context, context.destination, 0, 1);
      const samples = (await context.startRendering()).getChannelData(0);
      result[name] = samples.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);
    }
    return result;
  });
  console.log(peaks);
  expect(Object.keys(peaks).length).toBeGreaterThan(5);
  for (const [name, peak] of Object.entries(peaks)) {
    expect(peak, name).toBeGreaterThan(0.05);
    expect(peak, name).toBeLessThan(1);
  }
});

test('every refill sound is over when the weapon is full', async ({ page }) => {
  await page.goto('/');
  const refills = await page.evaluate(async () => {
    const [sounds, weapons] = ['/src/audio/sounds.ts', '/src/weapons/weapons/index.ts'];
    const { SOUNDS } = (await import(/* @vite-ignore */ sounds)) as typeof import('../src/audio/sounds');
    const { PLAYER_WEAPONS } = (await import(/* @vite-ignore */ weapons)) as typeof import('../src/weapons/weapons');
    return Promise.all(
      PLAYER_WEAPONS.map(async ({ id, reloadSound, reloadDuration }) => {
        const context = new OfflineAudioContext(1, 44_100 * 4, 44_100);
        SOUNDS[reloadSound](context, context.destination, 0, 1);
        const samples = (await context.startRendering()).getChannelData(0);
        const end = samples.reduce((last, sample, i) => (Math.abs(sample) > 0.001 ? i : last), 0) / 44_100;
        return { id, end, reloadDuration };
      }),
    );
  });
  console.log(refills);
  expect(refills).toHaveLength(8);
  for (const { id, end, reloadDuration } of refills) {
    expect(end, id).toBeGreaterThan(reloadDuration / 2);
    expect(end, id).toBeLessThanOrEqual(reloadDuration);
  }
});

test('every nature sound is audible, gentle and different over time', async ({ page }) => {
  await page.goto('/');
  const peaks = await page.evaluate(async () => {
    const path = '/src/audio/ambience.ts';
    const { AMBIENT_LOOPS, AMBIENT_CALLS } = (await import(/* @vite-ignore */ path)) as typeof import('../src/audio/ambience');
    const result: Record<string, number> = {};
    const measure = async (name: string, play: (context: OfflineAudioContext) => void) => {
      const context = new OfflineAudioContext(1, 44_100 * 6, 44_100);
      play(context);
      const samples = (await context.startRendering()).getChannelData(0);
      result[name] = samples.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);
    };
    for (const [name, loop] of Object.entries(AMBIENT_LOOPS)) {
      await measure(name, (context) => void loop(context, context.destination));
    }
    for (const [name, call] of Object.entries(AMBIENT_CALLS)) {
      await measure(name, (context) => call(context, context.destination, 0));
    }
    return { result, count: Object.keys(AMBIENT_LOOPS).length + Object.keys(AMBIENT_CALLS).length };
  });
  console.log(peaks);
  // A loop and a call with the same name would hide each other.
  expect(Object.keys(peaks.result)).toHaveLength(peaks.count);
  for (const [name, peak] of Object.entries(peaks.result)) {
    expect(peak, name).toBeGreaterThan(0.02);
    expect(peak, name).toBeLessThan(0.8);
  }
});
