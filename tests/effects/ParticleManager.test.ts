import { describe, expect, it } from 'vitest';
import { ParticleManager } from '../../src/effects/ParticleManager';
import { STEP } from '../../src/game/GameLoop';
import { WATER_GUN } from '../../src/weapons/weapons/WaterGun';

const splash = WATER_GUN.effects.find((effect) => effect.type === 'splash')!;

describe('ParticleManager', () => {
  it('throws droplets away from the surface, then removes them', () => {
    const particles = new ParticleManager();
    particles.splash({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, splash);
    expect(particles.active).toHaveLength(splash.count);
    const average = particles.active.reduce((sum, { velocity }) => sum + velocity.x, 0) / splash.count;
    expect(average).toBeGreaterThan(0);
    for (let t = 0; t <= splash.lifetime; t += STEP) particles.step(STEP);
    expect(particles.active).toHaveLength(0);
  });

  it('stays within its pool when overloaded', () => {
    const particles = new ParticleManager();
    for (let i = 0; i < 1000; i++) particles.splash({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, splash);
    expect(particles.active.length).toBeLessThan(1000);
  });
});
