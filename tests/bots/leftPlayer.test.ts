import { describe, expect, it } from 'vitest';
import { STEP } from '../../src/game/GameLoop';
import { PRACTICE } from '../../src/game-modes/modes';
import { PLAYGROUND } from '../../src/maps/maps/playground';
import { createGame } from '../helpers';

describe('somebody who leaves the match', () => {
  it('is not sprayed any more', async () => {
    const { world, run } = await createGame(PLAYGROUND, PRACTICE, { bots: 1 });
    const human = world.addHuman({ id: 'guest', name: 'Guest', color: 'toyBlue', team: 'blue' });
    const bot = world.bots.bots[0]!;
    // Past the rest at the start.
    run(12);
    const { x, y, z } = bot.position;
    for (let i = 0; i < Math.round(2 / STEP) && !bot.isAttacking; i++) {
      human.sim.controller.teleport({ x: x + 2, y, z });
      bot.step([human.asOpponent], () => true, null, false, STEP);
    }
    expect(bot.target).toBe(human.sim.competitor);

    world.removeHuman('guest');
    bot.step([], () => false, null, true, STEP);
    expect(bot.target).toBeNull();
  });
});
