import { describe, expect, it } from 'vitest';
import { BOT_CONFIGS } from '../../src/bots/BotConfig';
import { SPLASH_BATTLE } from '../../src/game-modes/modes';
import { MAPS } from '../../src/maps/maps';
import { createGame } from '../helpers';

describe('hard bots', () => {
  for (const { id, load } of MAPS) {
    it(`step aside and go after the player without getting stuck or falling into holes: ${id}`, async () => {
      const map = await load();
      for (const level of ['hard', 'expert'] as const) {
        const game = await createGame(map, SPLASH_BATTLE, { matchSeconds: 600, botConfig: BOT_CONFIGS[level] });
        const { nav, bots } = game.world;
        const lowest = Math.min(...nav.points.map(({ y }) => y));
        const resting = bots.bots.map(() => 0);
        const last = bots.bots.map(() => ({ x: 0, z: 0 }));
        let aside = 0;
        for (let i = 0; i < 120; i++) {
          game.run(1, { forward: 1, right: i % 3 ? 1 : -1 }, {}, () => {
            for (const bot of bots.bots) {
              expect(bot.position.y).toBeGreaterThan(lowest - 0.4);
              if (bot.phase === 'spray' && Math.hypot(bot.velocity.x, bot.velocity.z) > 1) aside++;
            }
          });
          bots.bots.forEach((bot, b) => {
            const { x, z } = bot.position;
            const still = Math.hypot(x - last[b]!.x, z - last[b]!.z) < 0.2 && bot.phase === 'walk';
            resting[b] = still ? resting[b]! + 1 : 0;
            last[b] = { x, z };
            expect(resting[b], `${level} ${bot.character.name} at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeLessThan(6);
          });
        }
        expect(aside).toBeGreaterThan(0);
      }
    });
  }
});
