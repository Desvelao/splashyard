import type { ColorName } from '../style/VisualStyle';
import type { Vec3 } from '../utils/MathUtils';
import { ObjectPool } from '../utils/ObjectPool';

const CAPACITY = 480;
const GRAVITY = 9;
const CONFETTI_DRAG = 2.2;

/** A group of particles thrown out together. */
export interface ParticleBurst {
  colors: readonly ColorName[];
  /** Number of particles. */
  count: number;
  /** Speed in m/s. */
  speed: number;
  /** Particle radius in metres. */
  size: number;
  /** Seconds. */
  lifetime: number;
  /** Flat pieces of paper instead of drops. */
  confetti?: boolean;
  /** Downward acceleration in m/s². */
  gravity?: number;
  /** Uses the colour of the projectile instead of `colors`. */
  matchProjectile?: boolean;
}

export interface Particle {
  readonly position: Vec3;
  readonly velocity: Vec3;
  color: ColorName;
  /** Radius when new. */
  size: number;
  age: number;
  lifetime: number;
  gravity: number;
  confetti: boolean;
  /** Random number from 0 to 1, for spinning. */
  spin: number;
}

/** Short-lived decoration such as splash droplets. Never affects gameplay. */
export class ParticleManager {
  private readonly pool = new ObjectPool<Particle>(CAPACITY, () => ({
    position: { x: 0, y: 0, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    color: 'white',
    size: 0,
    age: 0,
    lifetime: 0,
    gravity: GRAVITY,
    confetti: false,
    spin: 0,
  }));

  /** Share of the particles that are created, for slower computers. */
  density = 1;

  constructor(private readonly random: () => number = Math.random) {}

  get active(): readonly Particle[] {
    return this.pool.activeItems;
  }

  /** Throws droplets away from a surface. */
  splash(point: Vec3, normal: Vec3, effect: ParticleBurst, colors = effect.colors): void {
    const { random } = this;
    const count = Math.max(1, Math.round(effect.count * this.density));
    for (let i = 0; i < count; i++) {
      const particle = this.pool.acquire();
      if (!particle) return;
      const { position, velocity } = particle;
      // Just off the surface, so that new droplets are not half buried.
      position.x = point.x + normal.x * effect.size;
      position.y = point.y + normal.y * effect.size;
      position.z = point.z + normal.z * effect.size;
      const out = effect.speed * (0.4 + 0.6 * random());
      const side = effect.speed * 1.2;
      velocity.x = normal.x * out + (random() - 0.5) * side;
      velocity.y = normal.y * out + (random() - 0.5) * side + effect.speed * 0.3;
      velocity.z = normal.z * out + (random() - 0.5) * side;
      particle.color = colors[i % colors.length] ?? 'white';
      particle.size = effect.size * (0.6 + 0.8 * random());
      particle.gravity = effect.gravity ?? GRAVITY;
      particle.confetti = effect.confetti ?? false;
      particle.spin = random();
      particle.age = 0;
      particle.lifetime = effect.lifetime * (0.6 + 0.4 * random());
    }
  }

  clear(): void {
    this.pool.update(() => false);
  }

  step(dt: number): void {
    this.pool.update((particle) => {
      const { position, velocity } = particle;
      particle.age += dt;
      velocity.y -= particle.gravity * dt;
      if (particle.confetti) {
        // Paper falls slowly.
        const kept = Math.exp(-CONFETTI_DRAG * dt);
        velocity.x *= kept;
        velocity.y *= kept;
        velocity.z *= kept;
      }
      position.x += velocity.x * dt;
      position.y += velocity.y * dt;
      position.z += velocity.z * dt;
      return particle.age < particle.lifetime;
    });
  }
}
