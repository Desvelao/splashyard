import { expect } from 'vitest';
import { BOT_CONFIGS, type BotLevel } from '../../src/bots/BotConfig';
import { PRACTICE } from '../../src/game-modes/modes';
import { PLAYGROUND } from '../../src/maps/maps/playground';
import { createGame } from '../helpers';

/** How often bots hit a player who stands still, or runs from side to side in the open. Always with the same weapon, so that only the level counts. */
async function countHits(level: BotLevel, runs: boolean): Promise<number> {
  let hits = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const game = await createGame(PLAYGROUND, PRACTICE, { matchSeconds: 600, seed, botConfig: BOT_CONFIGS[level], weapons: ['water-gun'] });
    for (let i = 0; i < 100; i++) game.run(1, runs ? { right: i % 2 ? 1 : -1 } : {});
    hits += game.count('playerHit') + game.world.you.timesSoaked;
  }
  return hits;
}

/** Every level is harder than the one before. The best ones differ less, because soaked players are protected for a while. */
export async function expectHarder(runs: boolean): Promise<void> {
  const easy = await countHits('easy', runs);
  const normal = await countHits('normal', runs);
  const hard = await countHits('hard', runs);
  const expert = await countHits('expert', runs);
  const all = [easy, normal, hard, expert].join(' < ');
  expect(normal, all).toBeGreaterThan(easy * 1.5);
  expect(hard, all).toBeGreaterThan(normal * 1.3);
  expect(expert, all).toBeGreaterThan(hard * 1.03);
}
