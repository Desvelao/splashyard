import { describe, expect, it } from 'vitest';
import { Bot } from '../../src/bots/Bot';
import type { BotArms } from '../../src/bots/BotArms';
import { BOT_CONFIG } from '../../src/bots/BotConfig';
import { NavGraph, type NavProbe } from '../../src/bots/NavGraph';
import { Competitor } from '../../src/game/Competitor';
import { STEP } from '../../src/game/GameLoop';
import type { PlayerMovement } from '../../src/player/PlayerMovement';
import { DEG_TO_RAD, type Vec3 } from '../../src/utils/MathUtils';

/** A wall at x = 5 that ends at z = 6, so that the way from 0 to 10 first leads away from it. */
const probe: NavProbe = {
  isClear: (from, to) => {
    if ((from.x - 5) * (to.x - 5) >= 0) return true;
    return from.z + ((to.z - from.z) * (5 - from.x)) / (to.x - from.x) > 6;
  },
  groundBelow: () => 0,
};
const at = (x: number, z: number): Vec3 => ({ x, y: 0, z });
const START = at(0, 0);
const PLACE = at(10, 0);

/** Walks where it looks. */
function walker(): PlayerMovement {
  const position = at(0, 0);
  return {
    position,
    velocity: at(0, 0),
    teleport: (to: Vec3) => void Object.assign(position, to),
    step: ({ forward }: { forward: number }, yaw: number, dt: number) => {
      position.x -= Math.sin(yaw * DEG_TO_RAD) * forward * 3 * dt;
      position.z -= Math.cos(yaw * DEG_TO_RAD) * forward * 3 * dt;
    },
  } as unknown as PlayerMovement;
}

describe('a bot in a hurry', () => {
  it('takes the way around an obstacle, although it first leads away from the place', () => {
    const nav = new NavGraph([START, at(0, 10), at(10, 10), PLACE], probe);
    expect(nav.next(0, 3)).toBe(1);
    const movement = walker();
    const bot = new Bot(
      new Competitor('bot', 'Bot', 'toyRed', false, 'bot', null), BOT_CONFIG.characters[0]!, BOT_CONFIG, movement, nav,
      probe.isClear, () => {}, () => 0, {} as BotArms, () => false,
    );
    bot.spawn(0);
    let closest = Infinity;
    for (let i = 0; i < 20 / STEP; i++) {
      bot.step([], () => false, { goal: PLACE, urgent: true }, false, STEP);
      closest = Math.min(closest, Math.hypot(movement.position.x - PLACE.x, movement.position.z - PLACE.z));
    }
    expect(closest).toBeLessThan(1);
  });
});
