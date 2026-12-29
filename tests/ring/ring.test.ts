import { describe, expect, it } from 'vitest';
import { Competitor } from '../../src/game/Competitor';
import { hasWon } from '../../src/game/results';
import { LAST_ONE_DRY } from '../../src/game-modes/modes';
import { PLAYGROUND } from '../../src/maps/maps/playground';
import { beyondRing, RING_CONFIG, SafeRing } from '../../src/ring/SafeRing';
import { createGame, seeded } from '../helpers';

const at = (x: number, z: number) => ({ x, y: 0, z });

describe('the dry circle', () => {
  it('begins around everything, gets smaller, and disappears', () => {
    const places = [at(-20, 0), at(20, 5), at(0, 30)];
    const ring = new SafeRing([at(5, 5), at(-5, 0)], places, seeded(1));
    ring.reset();
    for (const place of places) expect(beyondRing(ring, place)).toBeLessThanOrEqual(-RING_CONFIG.spare);
    const start = ring.radius;
    ring.update(RING_CONFIG.shrinksFrom);
    expect(ring.radius).toBe(start);
    let last = start;
    for (let progress = 0.15; progress < RING_CONFIG.smallFrom; progress += 0.05) {
      ring.update(progress);
      expect(ring.radius).toBeLessThan(last);
      last = ring.radius;
    }
    ring.update(RING_CONFIG.closesFrom);
    expect(ring.radius).toBeCloseTo(RING_CONFIG.small);
    ring.update(RING_CONFIG.goneFrom);
    expect(ring.radius).toBe(0);
  });
});

describe('Last One Dry', () => {
  const rules = () => {
    const [you, a, b] = ['you', 'a', 'b'].map((id) => new Competitor(id, id, 'toyRed', id === 'you', id, null)) as [Competitor, Competitor, Competitor];
    const ring = { x: 0, z: 0, radius: 10 };
    const mode = LAST_ONE_DRY.create(LAST_ONE_DRY, {
      competitors: [you, a, b], territory: null, items: null, ring, hunted: [], shotSpeed: () => 13,
      present: () => [], dropPlace: (place) => place, itemChanged: () => {}, random: () => 0.5,
    });
    const places = () => mode.standings().map(({ id, points }) => [id, points]);
    return { you, a, b, mode, places };
  };

  it('ranks everybody by when they went out', () => {
    const { you, a, b, mode, places } = rules();
    expect(mode.isDecided()).toBe(false);
    mode.soaked(you, a);
    expect(mode.isDecided()).toBe(false);
    mode.soaked(null, b);
    expect(mode.isDecided()).toBe(true);
    expect(places()).toEqual([['you', 2], ['b', 1], ['a', 0]]);
    expect(hasWon(mode.standings(), 'you')).toBe(true);
  });

  it('is over when only bots are left, and counts people who leave', () => {
    const first = rules();
    first.mode.soaked(first.a, first.you);
    expect(first.mode.isDecided()).toBe(true);
    expect(first.places()).toEqual([['a', 1], ['b', 1], ['you', 0]]);
    const second = rules();
    second.you.hasLeft = true;
    second.mode.step(0.1);
    second.mode.step(0.1);
    expect(second.a.points).toBe(1);
    expect(second.mode.isDecided()).toBe(true);
  });

  it('sends bots inside before the rain gets them', () => {
    const { a, mode } = rules();
    expect(mode.botTask(a, at(2, 2))).toBeNull();
    expect(mode.botTask(a, at(9, 0))).toEqual({ goal: at(0, 0), urgent: true });
  });
});

describe('the rain', () => {
  it('soaks a player outside in a while, and never one inside', async () => {
    const { world, run, count } = await createGame(PLAYGROUND, LAST_ONE_DRY, { bots: 0, matchSeconds: 100 });
    const ring = world.ring!;
    run(1);
    // Nobody has gone out yet, so being alone does not end the match.
    expect(world.match.phase).toBe('running');
    ring.update = () => {};
    Object.assign(ring, { x: 0, z: 14, radius: 3 });
    world.player.teleport({ x: 0, y: 0.05, z: 14 });
    run(10);
    expect(world.wetness.level).toBe(0);
    world.player.teleport({ x: 12, y: 0.05, z: 14 });
    run(RING_CONFIG.soakSeconds / 2);
    expect(world.wetness.level).toBeCloseTo(0.5, 1);
    // Back inside, it dries again.
    world.player.teleport({ x: 0, y: 0.05, z: 14 });
    run(8);
    expect(world.wetness.level).toBe(0);
    world.player.teleport({ x: 12, y: 0.05, z: 14 });
    run(RING_CONFIG.soakSeconds + 0.2);
    expect(world.you.isOut).toBe(true);
    expect(count('soaked')).toBe(1);
    expect(count('matchEnded')).toBe(1);
  });
});
