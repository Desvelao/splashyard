import { beforeEach, describe, expect, it } from 'vitest';
import type { Hit, HitRegistry, Hittable } from '../../src/combat/Hittable';
import { roundColor } from '../../src/weapons/balloonMotion';
import { resolveImpact } from '../../src/combat/resolveImpact';
import { STEP } from '../../src/game/GameLoop';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import type { Projectile } from '../../src/weapons/Projectile';
import { ProjectileManager } from '../../src/weapons/ProjectileManager';
import { Weapon } from '../../src/weapons/Weapon';
import { SWITCH_TIME, WeaponManager, type WeaponInput } from '../../src/weapons/WeaponManager';
import { PLAYER_WEAPONS } from '../../src/weapons/weapons';
import { BUBBLE_GUN } from '../../src/weapons/weapons/BubbleGun';
import { FOAM_DART_BLASTER } from '../../src/weapons/weapons/FoamDartBlaster';
import { PAINT_BLASTER } from '../../src/weapons/weapons/PaintBlaster';
import { SLINGSHOT } from '../../src/weapons/weapons/Slingshot';
import { WATER_BALLOON } from '../../src/weapons/weapons/WaterBalloon';
import { WATER_GUN } from '../../src/weapons/weapons/WaterGun';

const NONE: WeaponInput = { trigger: false, reload: false, select: null, cycle: 0 };
const AIM = { eye: { x: 0, y: 1.5, z: 0 }, yaw: 0, pitch: 0 };

function run(weapon: Weapon, seconds: number, trigger: boolean): number {
  let shots = 0;
  for (let i = 0; i < Math.round(seconds / STEP); i++) shots += weapon.step(trigger, false, STEP);
  return shots;
}

describe('firing modes', () => {
  it('single: fires once per press', () => {
    const weapon = new Weapon(WATER_BALLOON);
    expect(run(weapon, 2, true)).toBe(1);
    expect(run(weapon, 0.1, false)).toBe(0);
    expect(run(weapon, 0.1, true)).toBe(1);
  });

  it('single: remembers a press during the cooldown, but only one', () => {
    const weapon = new Weapon(WATER_BALLOON);
    let shots = 0;
    for (let i = 0; i < 6; i++) shots += run(weapon, STEP, i % 2 === 0);
    expect(shots).toBe(1);
    expect(run(weapon, 2, false)).toBe(1);
  });

  it('charge: fires on release, stronger after a longer pull', () => {
    const weapon = new Weapon(SLINGSHOT);
    expect(run(weapon, 0.1, true)).toBe(0);
    expect(run(weapon, STEP, false)).toBe(1);
    const tap = weapon.lastShotCharge;
    run(weapon, 1, false);
    expect(run(weapon, 1, true)).toBe(0);
    expect(weapon.charge).toBe(1);
    expect(run(weapon, STEP, false)).toBe(1);
    expect(weapon.lastShotCharge).toBe(1);
    expect(tap).toBeGreaterThan(0);
    expect(tap).toBeLessThan(0.5);
  });

  it('charge: remembers a tap during the cooldown, but only one', () => {
    const weapon = new Weapon(SLINGSHOT);
    run(weapon, 0.1, true);
    expect(run(weapon, STEP, false)).toBe(1);
    let shots = 0;
    for (let i = 0; i < 6; i++) shots += run(weapon, STEP, i % 2 === 0);
    expect(shots).toBe(0);
    expect(run(weapon, 1, false)).toBe(1);
    expect(weapon.lastShotCharge).toBeCloseTo(SLINGSHOT.firing.type === 'charge' ? SLINGSHOT.firing.minimum : 0);
    expect(run(weapon, 1, false)).toBe(0);
  });

  it('charge: pulling again replaces a waiting tap, and a pause forgets it', () => {
    const tapAfterShot = () => {
      const weapon = new Weapon(SLINGSHOT);
      run(weapon, 0.1, true);
      run(weapon, STEP, false);
      run(weapon, STEP, true);
      run(weapon, STEP, false);
      return weapon;
    };
    const again = tapAfterShot();
    expect(run(again, 1, true)).toBe(0);
    expect(run(again, 1, false)).toBe(1);
    const paused = tapAfterShot();
    paused.release();
    expect(run(paused, 1, false)).toBe(0);
  });

  it('charge: does not fire after the trigger was let go of by a pause', () => {
    const weapon = new Weapon(SLINGSHOT);
    run(weapon, 0.5, true);
    weapon.release();
    expect(run(weapon, 0.5, false)).toBe(0);
    expect(weapon.ammo).toBe(SLINGSHOT.ammoCapacity);
  });
});

describe.each(PLAYER_WEAPONS)('$name', (config) => {
  it('counts ammunition down, reloads and fires again', () => {
    const weapon = new Weapon(config);
    let shots = 0;
    // Presses and releases, which works for every firing mode.
    for (let i = 0; !weapon.isReloading && i < 10_000; i++) {
      const before = weapon.ammo;
      const fired = weapon.step(i % 10 < 5, false, STEP);
      expect(weapon.ammo).toBe(before - fired);
      shots += fired;
    }
    expect(shots).toBe(config.ammoCapacity);
    run(weapon, config.reloadDuration + 0.05, false);
    expect(weapon.ammo).toBe(config.ammoCapacity);
  });
});

describe('WeaponManager', () => {
  let physics: PhysicsWorld;
  let projectiles: ProjectileManager;
  let manager: WeaponManager;

  const step = (input: Partial<WeaponInput>, seconds = STEP): number => {
    let shots = 0;
    for (let i = 0; i < Math.round(seconds / STEP); i++) shots += manager.step({ ...NONE, ...input }, AIM, STEP);
    return shots;
  };

  beforeEach(async () => {
    physics = await PhysicsWorld.create();
    projectiles = new ProjectileManager(physics.rayCast, { onHit: () => {} }, WATER_GUN);
    manager = new WeaponManager(PLAYER_WEAPONS, [0, 0, -0.3], { id: 'you', side: 'player' }, projectiles, physics.rayCast);
  });

  it('offers eight different weapons', () => {
    expect(new Set(PLAYER_WEAPONS.map(({ id }) => id)).size).toBe(8);
    expect(new Set(PLAYER_WEAPONS.map(({ category }) => category)).size).toBe(8);
  });

  it('switches by number and by wheel, wrapping around', () => {
    step({ select: 2 });
    expect(manager.active.config.id).toBe('slingshot');
    step({ cycle: 1 });
    expect(manager.active.config.id).toBe('paint-blaster');
    step({ select: 0 });
    step({ cycle: -1 });
    expect(manager.active.config.id).toBe('confetti-cannon');
    step({ select: 8 });
    expect(manager.active.config.id).toBe('confetti-cannon');
  });

  it('fires the chosen weapon, after a short delay', () => {
    step({ select: 3, trigger: true });
    expect(step({ trigger: true }, SWITCH_TIME / 2)).toBe(0);
    expect(step({ trigger: true }, SWITCH_TIME)).toBeGreaterThan(0);
    expect(projectiles.active[0]!.weapon.id).toBe('paint-blaster');
  });

  it('answers a quick click made while the weapon is being raised', () => {
    step({ select: 1 });
    step({ trigger: true });
    expect(step({}, SWITCH_TIME + 0.05)).toBe(1);
  });

  it('keeps separate ammunition for each weapon', () => {
    step({ trigger: true }, 1);
    const left = manager.active.ammo;
    expect(left).toBeLessThan(WATER_GUN.ammoCapacity);
    step({ select: 1 });
    expect(manager.active.ammo).toBe(WATER_BALLOON.ammoCapacity);
    step({ select: 0 });
    expect(manager.active.ammo).toBe(left);
  });

  describe('the colours of paint', () => {
    const shoot = (showsTanks: boolean): string[] => {
      const colors: string[] = [];
      step({ select: 3 });
      step({}, SWITCH_TIME);
      while (colors.length < 30) {
        projectiles.clear();
        if (step({ trigger: true, showsTanks }) > 0) colors.push(...projectiles.active.map(({ color }) => color));
      }
      return colors;
    };
    const POTS = ['toyBlue', 'toyYellow', 'toyRed'].flatMap((color) => Array<string>(10).fill(color));

    it('follow the pots while these show what is left', () => expect(shoot(true)).toEqual(POTS));

    it('are random otherwise', () => {
      const colors = shoot(false);
      expect(colors).not.toEqual(POTS);
      expect(new Set(colors.slice(0, 10)).size).toBeGreaterThan(1);
    });

    it('are always those of the team in a team', () => {
      manager = new WeaponManager(PLAYER_WEAPONS, [0, 0, -0.3], { id: 'you', side: 'orange', paint: 'toyOrange' }, projectiles, physics.rayCast);
      expect(new Set(shoot(true))).toEqual(new Set(['toyOrange']));
    });
  });

  it('throws balloons in the colours shown in the hand', () => {
    step({ select: 1 });
    step({}, SWITCH_TIME);
    for (let round = WATER_BALLOON.ammoCapacity; round > 0; round--) {
      expect(manager.active.ammo).toBe(round);
      projectiles.clear();
      step({ trigger: true });
      expect(projectiles.active.map(({ color }) => color)).toEqual([roundColor(WATER_BALLOON, round)]);
      step({}, 0.7);
    }
  });

  it('forgets the last shot when switching', () => {
    step({ trigger: true }, 0.2);
    expect(manager.sinceShot).toBeLessThan(0.1);
    step({ select: 1 });
    expect(manager.sinceShot).toBe(Infinity);
  });

  it('drops a half-pulled slingshot when switching', () => {
    step({ select: 2 });
    step({ trigger: true }, 0.6);
    step({ select: 0, trigger: true });
    step({ trigger: false }, 0.5);
    expect(projectiles.active).toHaveLength(0);
  });
});

describe('impacts', () => {
  const hits: Hit[] = [];
  const thing = (x: number, side: Hittable['side'] = 'neutral'): Hittable => ({
    side,
    isDown: false,
    centre: (out) => Object.assign(out, { x, y: 1, z: 0 }),
    takeHit: (hit) => void hits.push(hit),
  });
  const landed = (weapon = WATER_BALLOON, side: Hittable['side'] = 'player'): Projectile => ({
    position: { x: 0, y: 0, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    age: 0,
    weapon,
    color: 'toyRed',
    shooter: { id: 'you', side },
    charge: 1,
  });
  const at = (bodyId: number) => ({ point: { x: 0, y: 1, z: 0 }, normal: { x: 0, y: 1, z: 0 }, bodyId });
  const clear = () => true;

  beforeEach(() => void (hits.length = 0));

  it('area: reaches things nearby, weaker with distance, but not far away', () => {
    const registry: HitRegistry = new Map([[1, thing(0.5)], [2, thing(2)], [3, thing(9)]]);
    expect(resolveImpact(at(99), landed(), registry, clear)).toHaveLength(2);
    expect(hits[0]!.power).toBeGreaterThan(hits[1]!.power);
    expect(hits[1]!.power).toBeGreaterThan(0);
  });

  it('area: walls keep things dry, unless hit directly', () => {
    const registry: HitRegistry = new Map([[1, thing(0.5)], [2, thing(1)]]);
    expect(resolveImpact(at(1), landed(), registry, () => false)).toEqual([registry.get(1)]);
  });

  it('single shots only affect what they hit', () => {
    const registry: HitRegistry = new Map([[1, thing(0)], [2, thing(0.1)]]);
    expect(resolveImpact(at(2), landed(WATER_GUN), registry, clear)).toEqual([registry.get(2)]);
    expect(resolveImpact(at(99), landed(WATER_GUN), registry, clear)).toEqual([]);
  });

  it('bubbles slow, paint marks', () => {
    const registry: HitRegistry = new Map([[1, thing(0)]]);
    resolveImpact(at(1), landed(BUBBLE_GUN), registry, clear);
    resolveImpact(at(1), landed(PAINT_BLASTER), registry, clear);
    expect(hits[0]!.slow!.factor).toBeLessThan(1);
    expect(hits[0]!.paint).toBeUndefined();
    expect(hits[1]!.paint).toBe('toyRed');
  });

  it('foam darts only lie around for show: they hit like any other single shot', () => {
    expect(FOAM_DART_BLASTER.effects.some(({ type }) => type === 'drop')).toBe(true);
    const registry: HitRegistry = new Map([[1, thing(0)], [2, thing(0.1)]]);
    expect(resolveImpact(at(1), landed(FOAM_DART_BLASTER), registry, clear)).toEqual([registry.get(1)]);
    expect(hits).toEqual([{ by: 'you', power: FOAM_DART_BLASTER.power }]);
  });

  it('never affects the own side, and bots leave targets alone', () => {
    const registry: HitRegistry = new Map([[1, thing(0, 'player')], [2, thing(0, 'neutral')], [3, thing(0, 'bots')]]);
    expect(resolveImpact(at(99), landed(), registry, clear)).toHaveLength(2);
    expect(resolveImpact(at(99), landed(WATER_BALLOON, 'bots'), registry, clear)).toEqual([registry.get(1)]);
  });
});

describe('projectile flight', () => {
  it('differs: balloons drop, bubbles slow down and rise', async () => {
    const physics = await PhysicsWorld.create();
    const projectiles = new ProjectileManager(physics.rayCast, { onHit: () => {} }, WATER_GUN);
    for (const config of [WATER_BALLOON, BUBBLE_GUN]) {
      projectiles.fire(config, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }, { id: 'you', side: 'player' });
    }
    for (let i = 0; i < 60; i++) projectiles.step(STEP);
    const [balloon, bubble] = projectiles.active;
    expect(balloon!.position.y).toBeLessThan(-5);
    expect(bubble!.position.y).toBeGreaterThan(0);
    expect(-bubble!.velocity.z).toBeLessThan(BUBBLE_GUN.projectileSpeed / 2);
  });
});
