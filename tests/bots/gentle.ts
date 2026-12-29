import { describe, expect, it } from 'vitest';
import { PRACTICE } from '../../src/game-modes/modes';
import { PLAYGROUND } from '../../src/maps/maps/playground';
import { createGame } from '../helpers';

/** Easy bots with these weapons hit a player who stands still in the open, but rarely soak them. */
export function expectGentle(choices: ReadonlyArray<readonly [name: string, weapons: readonly string[]]>, hitZones = false): void {
  describe(`easy bots hit, but are gentle${hitZones ? ', also with zones' : ''}`, () => {
    it.each(choices)('%s', async (_name, weapons) => {
      let hits = 0;
      for (const seed of [1, 2, 3]) {
        const { world, run, count } = await createGame(PLAYGROUND, PRACTICE, { matchSeconds: 600, seed, weapons, hitZones });
        run(120);
        hits += count('playerHit');
        expect(world.you.timesSoaked).toBeLessThanOrEqual(5);
      }
      expect(hits).toBeGreaterThan(5);
    });
  });
}
