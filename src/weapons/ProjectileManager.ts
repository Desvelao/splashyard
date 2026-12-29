import { NEUTRAL } from '../combat/Hittable';
import type { ColorName } from '../style/VisualStyle';
import { copyVec, type Vec3 } from '../utils/MathUtils';
import { ObjectPool } from '../utils/ObjectPool';
import type { Projectile, RayCaster, RayHit, Shooter } from './Projectile';
import type { WeaponConfig } from './WeaponConfig';

const CAPACITY = 192;

export interface ProjectileEvents {
  onHit(hit: RayHit, projectile: Projectile): void;
  onFire?(projectile: Projectile): void;
  /** For weapons with `burstsNear`: where the projectile passes something between two points, or null. */
  findPass?(projectile: Projectile, from: Vec3, to: Vec3): Vec3 | null;
  /** The projectile reached the end of its life, or passed something, without hitting anything. */
  onExpire?(projectile: Projectile): void;
}

/** Moves all projectiles in the world and reports what they hit. */
export class ProjectileManager {
  private readonly pool: ObjectPool<Projectile>;
  private readonly next: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(
    private readonly rayCast: RayCaster,
    private readonly events: ProjectileEvents,
    placeholder: WeaponConfig,
    private readonly random: () => number = Math.random,
  ) {
    this.pool = new ObjectPool(CAPACITY, () => ({
      position: { x: 0, y: 0, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
      age: 0,
      weapon: placeholder,
      color: 'white',
      shooter: { id: '', side: NEUTRAL },
      charge: 1,
    }));
  }

  get active(): readonly Projectile[] {
    return this.pool.activeItems;
  }

  /** `direction` must be a unit vector. `charge` scales speed and power. Without a `color`, the weapon's are used. */
  fire(
    weapon: WeaponConfig,
    origin: Vec3,
    direction: Vec3,
    shooter: Shooter,
    charge = 1,
    random = this.random,
    color?: ColorName,
  ): void {
    const projectile = this.pool.acquire();
    if (!projectile) return;
    const speed = weapon.projectileSpeed * charge;
    copyVec(projectile.position, origin);
    projectile.velocity.x = direction.x * speed;
    projectile.velocity.y = direction.y * speed;
    projectile.velocity.z = direction.z * speed;
    projectile.age = 0;
    projectile.weapon = weapon;
    projectile.shooter = shooter;
    projectile.charge = charge;
    const colors = weapon.projectileColors;
    const leavesPaint = weapon.effects.some((effect) => effect.type === 'mark');
    projectile.color = color ?? ((leavesPaint && shooter.paint) || (colors[Math.floor(random() * colors.length)] ?? 'white'));
    this.events.onFire?.(projectile);
  }

  /** Shows a shot whose exact flight is known, e.g. from another computer. */
  launch(weapon: WeaponConfig, origin: Vec3, velocity: Vec3, color: ColorName, shooter: Shooter, charge: number): void {
    const projectile = this.pool.acquire();
    if (!projectile) return;
    copyVec(projectile.position, origin);
    copyVec(projectile.velocity, velocity);
    Object.assign(projectile, { age: 0, weapon, color, shooter, charge });
  }

  step(dt: number): void {
    this.pool.update((projectile) => this.move(projectile, dt));
  }

  clear(): void {
    this.pool.update(() => false);
  }

  /** Returns false when the projectile is finished. */
  private move(projectile: Projectile, dt: number): boolean {
    const { position, velocity, weapon, shooter } = projectile;
    projectile.age += dt;
    if (projectile.age > weapon.projectileLifetime) {
      this.events.onExpire?.(projectile);
      return false;
    }

    const kept = Math.exp(-weapon.projectileDrag * dt);
    velocity.x *= kept;
    velocity.z *= kept;
    velocity.y = velocity.y * kept - weapon.projectileGravity * dt;
    const { next } = this;
    next.x = position.x + velocity.x * dt;
    next.y = position.y + velocity.y * dt;
    next.z = position.z + velocity.z * dt;
    // Checks the whole path, so fast projectiles cannot skip over thin objects.
    const hit = this.rayCast(position, next, shooter.bodyId);
    if (hit) {
      this.events.onHit(hit, projectile);
      return false;
    }
    const pass = weapon.burstsNear ? this.events.findPass?.(projectile, position, next) : null;
    if (pass) {
      copyVec(position, pass);
      this.events.onExpire?.(projectile);
      return false;
    }
    copyVec(position, next);
    return true;
  }
}
