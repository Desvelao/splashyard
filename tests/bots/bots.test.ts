import { beforeEach, describe, expect, it } from 'vitest';
import { Bot } from '../../src/bots/Bot';
import { BOT_CONFIG } from '../../src/bots/BotConfig';
import type { GameWorld } from '../../src/game/GameWorld';
import { PRACTICE } from '../../src/game-modes/modes';
import { PLAYER_CONFIG } from '../../src/game/GameConfig';
import { STEP } from '../../src/game/GameLoop';
import { PLAYGROUND } from '../../src/maps/maps/playground';
import { PlayerWetness } from '../../src/player/PlayerWetness';
import { createGame, type TestGame } from '../helpers';

describe('bots in the playground', () => {
  let game: TestGame;
  let world: GameWorld;
  const run = (seconds: number, each?: () => void): void => game.run(seconds, {}, {}, each);
  const count = (name: string): number => game.count(name);
  /** Out of everyone's sight. */
  const hidePlayer = (): void => world.player.teleport({ x: 0, y: 2.45, z: 0 });

  beforeEach(async () => {
    game = await createGame(PLAYGROUND, PRACTICE, { matchSeconds: 600 });
    world = game.world;
  });

  it('have waypoints that are all connected', () => {
    const { links } = world.nav;
    const seen = new Set([0]);
    for (const node of seen) for (const link of links[node]!) seen.add(link);
    expect(seen.size).toBe(world.nav.points.length);
  });

  it('wander all over the ground without getting stuck', () => {
    hidePlayer();
    const visited = new Set<number>();
    const resting = world.bots.bots.map(() => 0);
    run(180, () => {
      world.bots.bots.forEach((bot, i) => {
        const { x, y, z } = bot.movement.position;
        expect(Math.abs(x)).toBeLessThan(20);
        expect(Math.abs(z)).toBeLessThan(20);
        expect(y).toBeLessThan(0.5);
        const { velocity } = bot.movement;
        const still = Math.hypot(velocity.x, velocity.z) < 0.3 && !bot.isAttacking;
        resting[i] = still ? resting[i]! + STEP : 0;
        expect(resting[i]).toBeLessThan(4);
        world.nav.points.forEach((point, p) => {
          if (Math.hypot(point.x - x, point.z - z) < 1) visited.add(p);
        });
      });
    });
    expect(visited.size).toBeGreaterThan(world.nav.points.length * 0.7);
  });

  it('warn before spraying, one at a time', () => {
    world.player.teleport({ x: -2, y: 0.05, z: 11 });
    let warned = false;
    run(60, () => {
      expect(world.bots.bots.filter((bot) => bot.isAttacking).length).toBeLessThanOrEqual(BOT_CONFIG.maxAttackers);
      warned ||= world.bots.bots.some((bot) => bot.phase === 'warn' && bot.sincePhase > BOT_CONFIG.warningTime * 0.8);
      if (count('botFired') > 0) expect(warned).toBe(true);
    });
    expect(count('botWarned')).toBeGreaterThan(0);
    expect(count('playerHit')).toBeGreaterThan(0);
  });

  it('are gentle: a player who stands still is soaked rarely', () => {
    run(120);
    expect(count('soaked')).toBeLessThanOrEqual(5);
    expect(count('playerHit')).toBeGreaterThan(5);
  });

  it('leave, give points and come back away from the player when soaked', () => {
    const bot = world.bots.bots[0]!;
    bot.takeHit({ by: 'you', power: BOT_CONFIG.hitsNeeded });
    expect(bot.isDown).toBe(true);
    expect(world.you.points).toBe(PRACTICE.pointsPerSoak);
    bot.takeHit({ by: 'you', power: 100 });
    expect(world.you.soaks).toBe(1);
    run(BOT_CONFIG.respawnDelay + 0.1);
    expect(bot.isDown).toBe(false);
    expect(bot.soaked).toBe(0);
    const { position } = bot.movement;
    const player = world.player.movement.position;
    expect(Math.hypot(position.x - player.x, position.z - player.z)).toBeGreaterThan(7);
  });

  it('are slowed by bubbles and coloured by paint, for a while', () => {
    hidePlayer();
    const bot: Bot = world.bots.bots[0]!;
    const distance = (): number => {
      let sum = 0;
      run(2, () => (sum += Math.hypot(bot.movement.velocity.x, bot.movement.velocity.z) * STEP));
      return sum;
    };
    bot.takeHit({ by: 'you', power: 1, paint: 'toyRed', slow: { factor: 0.3, seconds: 2.2 } });
    const slow = distance();
    expect(bot.paint.has('toyRed')).toBe(true);
    run(1);
    expect(distance()).toBeGreaterThan(slow * 1.5);
    run(10);
    expect(bot.paint.size).toBe(0);
  });
});

describe('PlayerWetness', () => {
  const { wetness: config } = PLAYER_CONFIG;
  let soaked = 0;
  const create = (): PlayerWetness => {
    soaked = 0;
    const wetness = new PlayerWetness('player', 'you', config, () => ({ x: 0, y: 0, z: 0 }), 0.8, () => {}, () => soaked++);
    return wetness;
  };

  it('dries after a while', () => {
    const wetness = create();
    for (let i = 0; i < 5; i++) wetness.takeHit({ by: 'x', power: 1 });
    const wet = wetness.level;
    wetness.step(config.dryDelay - 0.1);
    expect(wetness.level).toBe(wet);
    for (let i = 0; i < 600; i++) wetness.step(STEP);
    expect(wetness.level).toBe(0);
  });

  it('soaks after enough hits, then protects for a moment', () => {
    const wetness = create();
    for (let i = 0; i < config.hitsNeeded; i++) wetness.takeHit({ by: 'x', power: 1 });
    expect(soaked).toBe(1);
    expect(wetness.level).toBe(0);
    wetness.takeHit({ by: 'x', power: 5 });
    expect(wetness.level).toBe(0);
    wetness.step(config.protectionTime + 0.1);
    wetness.takeHit({ by: 'x', power: 1 });
    expect(wetness.level).toBeGreaterThan(0);
  });
});
