import { describe, expect, it } from 'vitest';
import { SPLASH_BATTLE } from '../../src/game-modes/modes';
import { createGame } from '../helpers';
import { ALL_MAPS } from './allMaps';

describe.each(ALL_MAPS.filter(({ meetingPoints }) => meetingPoints))('$name', (map) => {
  it('has meeting points on waypoints', async () => {
    const { world } = await createGame(map, SPLASH_BATTLE, { bots: 0 });
    for (const [x, , z] of map.meetingPoints!) {
      const { points } = world.nav;
      const near = points[world.nav.nearest({ x, y: 0, z })]!;
      expect(Math.hypot(near.x - x, near.z - z)).toBe(0);
    }
  });

  it('is not too big for the usual number of bots: they meet and soak each other', async () => {
    let soaks = 0;
    for (const seed of [1, 2, 3]) {
      const { world, run } = await createGame(map, SPLASH_BATTLE, { matchSeconds: 300, seed });
      world.humans[0]!.wetness.isAway = true;
      run(180);
      soaks += world.competitors.reduce((sum, one) => sum + one.soaks, 0);
    }
    // One every half a minute.
    expect(soaks).toBeGreaterThanOrEqual(18);
  });
});
