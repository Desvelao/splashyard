import { describe, expect, it } from 'vitest';
import { STEP } from '../../src/game/GameLoop';
import { Weapon } from '../../src/weapons/Weapon';
import { WATER_GUN } from '../../src/weapons/weapons/WaterGun';

const config = { ...WATER_GUN, fireRate: 14, ammoCapacity: 70, reloadDuration: 1 };

function run(weapon: Weapon, seconds: number, trigger: boolean, reload = false): number {
  let shots = 0;
  for (let i = 0; i < Math.round(seconds / STEP); i++) shots += weapon.step(trigger, reload && i === 0, STEP);
  return shots;
}

describe('Weapon', () => {
  it('fires at once, then at the configured rate', () => {
    const weapon = new Weapon(config);
    expect(weapon.step(true, false, STEP)).toBe(1);
    expect(weapon.step(true, false, STEP)).toBe(0);
    expect(Math.abs(run(weapon, 3, true) - 42)).toBeLessThanOrEqual(1);
  });

  it('supports rates faster than the simulation', () => {
    expect(Math.abs(run(new Weapon({ ...config, fireRate: 150, ammoCapacity: 1000 }), 2, true) - 300)).toBeLessThan(4);
  });

  it('does not save up shots while waiting, or fire faster when clicking', () => {
    const weapon = new Weapon(config);
    run(weapon, 2, false);
    expect(weapon.step(true, false, STEP)).toBe(1);
    expect(weapon.step(false, false, STEP)).toBe(0);
    expect(weapon.step(true, false, STEP)).toBe(0);
  });

  it('uses one unit of ammo per shot', () => {
    const weapon = new Weapon(config);
    const shots = run(weapon, 1, true);
    expect(weapon.ammo).toBe(70 - shots);
    expect(weapon.level).toBeCloseTo((70 - shots) / 70);
  });

  it('refills by itself when empty, and cannot fire meanwhile', () => {
    const weapon = new Weapon({ ...config, ammoCapacity: 5 });
    let shots = 0;
    while (!weapon.isReloading) shots += weapon.step(true, false, STEP);
    expect(shots).toBe(5);
    expect(run(weapon, 0.9, true)).toBe(0);
    expect(run(weapon, 0.2, true)).toBeGreaterThan(0);
  });

  it('refills on request, showing a rising level', () => {
    const weapon = new Weapon(config);
    run(weapon, 2, true);
    const before = weapon.level;
    run(weapon, 0.5, false, true);
    expect(weapon.isReloading).toBe(true);
    expect(weapon.level).toBeGreaterThan(before);
    expect(weapon.level).toBeLessThan(1);
    run(weapon, 0.6, false);
    expect(weapon.isReloading).toBe(false);
    expect(weapon.ammo).toBe(70);
  });

  it('ignores a refill request when full', () => {
    const weapon = new Weapon(config);
    weapon.step(false, true, STEP);
    expect(weapon.isReloading).toBe(false);
  });
});
