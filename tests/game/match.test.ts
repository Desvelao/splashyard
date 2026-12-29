import { beforeEach, describe, expect, it } from 'vitest';
import { STEP } from '../../src/game/GameLoop';
import { resolveGameOptions } from '../../src/game/GameOptions';
import type { GameWorld } from '../../src/game/GameWorld';
import { PRACTICE } from '../../src/game-modes/modes';
import { Match } from '../../src/game/Match';
import { PLAYGROUND } from '../../src/maps/maps/playground';
import { TARGETS } from '../../src/targets/TargetConfig';
import type { WeaponInput } from '../../src/weapons/WeaponManager';
import { createGame, type TestGame } from '../helpers';

describe('Match', () => {
  it('counts down to zero, not further', () => {
    const match = new Match(2);
    expect(match.secondsLeft).toBe(2);
    for (let i = 0; i < 60; i++) match.step(STEP);
    expect(match.secondsLeft).toBe(1);
    expect(match.isOver).toBe(false);
    for (let i = 0; i < 90; i++) match.step(STEP);
    expect(match.isOver).toBe(true);
    expect(match.secondsLeft).toBe(0);
    match.reset();
    expect(match.secondsLeft).toBe(2);
  });
});

describe('Match with a countdown', () => {
  it('runs the countdown first, without losing match time', () => {
    const match = new Match(2, 1);
    expect(match.phase).toBe('intro');
    for (let i = 0; i < 60; i++) match.step(STEP);
    expect(match.phase).toBe('running');
    expect(match.secondsLeft).toBe(2);
  });
});

describe('game options', () => {
  const none = { mapId: null, modeId: null, bots: null, botLevel: null, weapons: null, hitZones: null, matchSeconds: null, lag: 0 };
  it('reads values, limits them, and ignores nonsense', () => {
    expect(resolveGameOptions('')).toEqual(none);
    expect(resolveGameOptions('?map=backyard&mode=practice&bots=0&minutes=2')).toEqual({
      mapId: 'backyard',
      modeId: 'practice',
      bots: 0,
      botLevel: null,
      weapons: null,
      hitZones: null,
      matchSeconds: 120,
      lag: 0,
    });
    expect(resolveGameOptions('?bots=99&minutes=-5')).toEqual({ ...none, bots: 7, matchSeconds: 6 });
    expect(resolveGameOptions('?level=expert')).toEqual({ ...none, botLevel: 'expert' });
    expect(resolveGameOptions('?weapons=Only%20water')).toEqual({ ...none, weapons: 'Only water' });
    expect(resolveGameOptions('?zones=1')).toEqual({ ...none, hitZones: true });
    expect(resolveGameOptions('?zones=0')).toEqual({ ...none, hitZones: false });
    expect(resolveGameOptions('?zones=yes')).toEqual(none);
    expect(resolveGameOptions('?level=angry')).toEqual(none);
    expect(resolveGameOptions('?bots=x&minutes=')).toEqual(none);
  });
});

describe('a whole practice match', () => {
  let game: TestGame;
  let world: GameWorld;
  const run = (seconds: number, weapon: Partial<WeaponInput> = {}): void => game.run(seconds, {}, weapon);
  /** Stands in front of the duck in the sandbox. */
  const faceDuck = (): void => {
    world.player.teleport({ x: 7.6, y: 0.15, z: 10.8 });
    world.player.camera.set(-40.6, -12);
  };

  beforeEach(async () => {
    game = await createGame(PLAYGROUND, PRACTICE, { bots: 0, matchSeconds: 12 });
    world = game.world;
  });

  it('scores, counts down, ends once, and then stands still', () => {
    faceDuck();
    run(2, { trigger: true });
    expect(world.you.points).toBe(TARGETS.duck.points);
    expect(world.you.targets).toBe(1);
    run(20);
    expect(game.count('countdown')).toBe(10);
    expect(game.count('matchEnded')).toBe(1);
    const { ammo } = world.weapons.active;
    run(1, { trigger: true });
    expect(world.weapons.active.ammo).toBe(ammo);
  });

  it.each([
    [0, 'water gun'], [1, 'water balloon'], [2, 'slingshot'], [3, 'paint blaster'], [4, 'bubble gun'],
    [5, 'snowball launcher'], [6, 'foam dart blaster'], [7, 'confetti cannon'],
  ])('weapon %i (%s) can take down a duck', (select) => {
    faceDuck();
    run(STEP, { select });
    // Pulls and lets go again and again, which suits every weapon.
    for (let i = 0; i < 8 && world.you.targets === 0; i++) {
      run(0.75, { trigger: true });
      run(0.25);
    }
    expect(world.you.points).toBe(TARGETS.duck.points);
  });

  it('starts over with everything back in place', () => {
    faceDuck();
    run(STEP, { select: 1 });
    run(1.5, { trigger: true });
    run(12);
    world.reset();
    expect(world.match.secondsLeft).toBe(12);
    expect(world.you.points).toBe(0);
    expect(world.weapons.activeIndex).toBe(0);
    for (const weapon of world.weapons.weapons) expect(weapon.ammo).toBe(weapon.config.ammoCapacity);
    expect(world.targets.targets.every((target) => !target.isDown)).toBe(true);
    expect(world.player.movement.position.x).toBe(PLAYGROUND.spawns[0]!.position[0]);
    game.log.length = 0;
    run(13);
    expect(game.log).toContain('matchEnded');
  });
});
