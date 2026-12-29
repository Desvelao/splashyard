import { describe, expect, it } from 'vitest';
import type { Bot } from '../../src/bots/Bot';
import { BOT_CONFIGS, type BotLevel } from '../../src/bots/BotConfig';
import type { GameModeConfig } from '../../src/game-modes/GameMode';
import { CAPTURE_THE_FLAG, GOLDEN_DUCK, PRACTICE, SPLASH_BATTLE } from '../../src/game-modes/modes';
import { PLAYGROUND } from '../../src/maps/maps/playground';
import { createGame, type TestGame } from '../helpers';

describe('levels of bots', () => {
  const start = (level: BotLevel, mode: GameModeConfig): Promise<TestGame> =>
    createGame(PLAYGROUND, mode, { matchSeconds: 600, botConfig: BOT_CONFIGS[level] });

  it('never go for the player when they are peaceful, but splash each other', async () => {
    const game = await start('peaceful', SPLASH_BATTLE);
    const { world } = game;
    world.player.teleport({ x: -2, y: 0.05, z: 11 });
    game.run(180, {}, {}, () => expect(world.bots.bots.some(({ target }) => target === world.you)).toBe(false));
    const soaks = world.bots.bots.reduce((sum, { competitor }) => sum + competitor.timesSoaked, 0);
    expect(soaks).toBeGreaterThan(0);
  });

  it('always warn first', async () => {
    const game = await start('expert', PRACTICE);
    const { warningTime } = BOT_CONFIGS.expert;
    const warned = new Map<Bot, number>();
    game.run(60, {}, {}, () => {
      for (const bot of game.world.bots.bots) {
        if (bot.phase === 'warn') warned.set(bot, bot.sincePhase);
        else if (bot.phase === 'spray') expect(warned.get(bot)).toBeGreaterThan(warningTime * 0.8);
        else warned.delete(bot);
      }
    });
    expect(game.count('botFired')).toBeGreaterThan(0);
  });

  for (const mode of [CAPTURE_THE_FLAG, GOLDEN_DUCK]) {
    it(`still care about the goal when they are experts: ${mode.id}`, async () => {
      const game = await start('expert', mode);
      game.run(240);
      expect(game.world.mode.standings().some(({ points, isYours }) => points > 0 && (mode.teams || !isYours))).toBe(true);
    });
  }
});
