import { expect, it } from 'vitest';
import { BOT_CONFIGS } from '../../src/bots/BotConfig';
import { LAST_ONE_DRY } from '../../src/game-modes/modes';
import { RING_CONFIG } from '../../src/ring/SafeRing';
import { createGame } from '../helpers';
import { ALL_MAPS } from '../maps/allMaps';

const levels = ['easy', 'expert'] as const;

it.each(ALL_MAPS.flatMap((map) => levels.map((level) => ({ name: map.name, level, map }))))(
  'Last One Dry on $name with $level bots: all begin apart, and the last one wins',
  async ({ map, level }) => {
    const { world, run, count } = await createGame(map, LAST_ONE_DRY, { matchSeconds: 180, botConfig: BOT_CONFIGS[level] });
    world.wetness.rain = () => {};
    for (let round = 1; round <= 2; round++) {
      const places = [world.player.movement.position, ...world.bots.bots.map(({ position }) => position)];
      places.forEach((a, i) => places.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(5)));
      // Nobody sees the player, so that the bots play it out.
      world.wetness.isAway = true;
      const outAfter = (seconds: number): number => {
        run(seconds);
        return world.competitors.filter(({ isOut }) => isOut).length;
      };
      expect(outAfter(RING_CONFIG.truceSeconds)).toBe(0);
      // Neither over at once, nor all left for the rain at the end.
      expect(outAfter(20)).toBeLessThanOrEqual(3);
      expect(outAfter(110)).toBeGreaterThanOrEqual(3);
      expect(outAfter(39.5)).toBe(7);
      expect(count('matchEnded')).toBe(round);
      expect(world.mode.standings()[0]).toMatchObject({ id: 'you', points: 7 });
      expect(new Set(world.competitors.map(({ points }) => points)).size).toBe(8);
      world.reset();
      expect(world.competitors.some(({ isOut }) => isOut)).toBe(false);
    }
  },
);
