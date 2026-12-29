import { describe, expect, it } from 'vitest';
import { PRACTICE } from '../../src/game-modes/modes';
import { aimCandidates, lookFactor } from '../../src/input/aimHelp';
import { MAPS } from '../../src/maps/maps';
import { createGame } from '../helpers';

const eye = { x: 0, y: 1, z: 0 };
const yes = (): boolean => true;
/** Looking north, at something `right` metres beside the middle. */
const factor = (right: number, distance: number, isClear = yes): number =>
  lookFactor({ eye, yaw: 0, pitch: 0 }, [{ x: right, y: 1, z: -distance }], isClear);

describe('help with aiming', () => {
  it('slows down on something, and less beside it', () => {
    expect(factor(0, 10)).toBe(0.5);
    const near = factor(1, 10);
    expect(near).toBeGreaterThan(0.5);
    expect(near).toBeLessThan(1);
    expect(factor(3, 10)).toBe(1);
  });

  it('does nothing far away, behind the player or behind a wall', () => {
    expect(factor(0, 30)).toBe(1);
    expect(factor(0, -10)).toBe(1);
    expect(factor(0, 10, () => false)).toBe(1);
    expect(lookFactor({ eye, yaw: 0, pitch: 0 }, [], yes)).toBe(1);
  });

  it('leaves out the own team and whoever is soaked', async () => {
    const { world } = await createGame(await MAPS[0]!.load(), PRACTICE, { bots: 2 });
    const { you, characters } = world;
    const targets = { targets: [] };
    expect(aimCandidates({ you, characters, targets })).toHaveLength(2);
    expect(aimCandidates(world)).toHaveLength(2 + world.targets.targets.length);
    const variants = [{ isDown: true }, { isAway: true }, { competitor: you }];
    for (const variant of variants) {
      const changed = characters.map((one) => ({ ...one, position: one.position, isDown: false, isAway: false, competitor: one.competitor, ...variant }));
      expect(aimCandidates({ you, characters: changed as never, targets })).toHaveLength(0);
    }
  });
});
