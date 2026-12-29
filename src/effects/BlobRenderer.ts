import type * as pc from 'playcanvas';
import type { ColorName, VisualStyle } from '../style/VisualStyle';
import { clamp, lerp, normalize, type Vec3 } from '../utils/MathUtils';
import type { ProjectileManager } from '../weapons/ProjectileManager';
import type { ProjectileType } from '../weapons/WeaponConfig';
import { DART_HALF_LENGTH, type FallenDarts } from './FallenDarts';
import { InstancedBlobs, type BlobShape } from './InstancedBlobs';
import type { PaintMark, PaintMarks } from './PaintMarks';
import type { Particle, ParticleManager } from './ParticleManager';

/** Length compared to width, per kind of projectile. */
const STRETCH: Record<Exclude<ProjectileType, 'dart'>, number> = {
  droplet: 5,
  balloon: 1.2,
  'foam-ball': 1,
  paint: 1.8,
  bubble: 1,
  snowball: 1,
  confetti: 1,
};
/** Shots leave the muzzle small and round, and reach full size and length after this many seconds. */
const GROW_TIME = 0.12;
const MUZZLE_SIZE = 0.2;
const MARK_SPREAD_TIME = 0.12;
const MARK_FADE_TIME = 1.5;
const MARK_DROPS = 5;
const MARK_LAYERS = 6;

/** Parts of a foam dart, compared to its radius. */
const DART_TIP = 1.12;
const DART_HOLE = 0.5;

/** Blobs above this radius use a second mesh, so that outlines suit their size. */
const LARGE_FROM = 0.08;
const SMALL_BASE = 0.06;
const LARGE_BASE = 0.2;

/** Draws projectiles, particles, paint spots and fallen darts from simple shapes. */
export class BlobRenderer {
  private readonly blobs = new Map<string, InstancedBlobs>();
  private readonly position: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly part: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(
    private readonly device: pc.GraphicsDevice,
    private readonly root: pc.Entity,
    private readonly style: VisualStyle,
    private readonly projectiles: ProjectileManager,
    private readonly particles: ParticleManager,
    private readonly marks: PaintMarks,
    private readonly fallen: FallenDarts,
  ) {}

  dispose(): void {
    for (const blobs of this.blobs.values()) blobs.dispose();
  }

  /** `secondsBack` is how far the drawn moment lies before the latest simulation step. */
  render(secondsBack: number): void {
    for (const blobs of this.blobs.values()) blobs.begin();

    for (const { weapon, position, velocity, age, color } of this.projectiles.active) {
      const growth = clamp((age - secondsBack) / GROW_TIME, 0, 1);
      const radius = weapon.projectileRadius * lerp(MUZZLE_SIZE, 1, growth);
      if (weapon.projectileType === 'dart') {
        const direction = normalize(velocity);
        // The tip is where the shot is.
        const middle = this.earlier(position, velocity, secondsBack);
        this.moveAlong(middle, direction, -radius * DART_HALF_LENGTH, middle);
        this.addDart(middle, direction, radius, color);
        continue;
      }
      const stretch = lerp(1, STRETCH[weapon.projectileType], growth);
      this.blobsFor(color, weapon.projectileRadius).add(
        this.earlier(position, velocity, secondsBack),
        velocity,
        radius,
        stretch,
      );
    }
    for (const particle of this.particles.active) {
      const { color, position, velocity, size, age, lifetime } = particle;
      if (particle.confetti) {
        this.addConfetti(particle, secondsBack);
        continue;
      }
      // Shrinking away looks the same in every style, unlike transparency.
      const radius = size * Math.sqrt(Math.max(0, 1 - age / lifetime));
      this.blobsFor(color, size).add(this.earlier(position, velocity, secondsBack), velocity, radius, 1);
    }
    for (const mark of this.marks.active) this.addMark(mark);
    for (const dart of this.fallen.active) {
      const flat = Math.cos(dart.pitch);
      const direction = { x: Math.sin(dart.yaw) * flat, y: Math.sin(dart.pitch), z: Math.cos(dart.yaw) * flat };
      const middle = dart.resting ? dart.position : this.earlier(dart.position, dart.velocity, secondsBack);
      this.addDart(middle, direction, dart.radius * this.fallen.size(dart), dart.color);
    }

    for (const blobs of this.blobs.values()) blobs.end();
  }

  /** A stick of foam with a soft round tip, and a hole at the back. `direction` must be a unit vector. */
  private addDart(middle: Vec3, direction: Vec3, radius: number, color: ColorName): void {
    if (radius <= 0) return;
    const end = radius * DART_HALF_LENGTH;
    const tip = radius * DART_TIP;
    const { part } = this;
    this.moveAlong(middle, direction, -tip / 2, part);
    this.blobsFor(color, radius, 'tube').add(part, direction, radius, (end * 2 - tip) / (radius * 2));
    this.moveAlong(middle, direction, end - tip, part);
    this.blobsFor('toyOrange', radius).add(part, direction, tip, 1);
    this.moveAlong(middle, direction, -end, part);
    this.blobsFor('black', radius, 'disc').add(part, direction, radius * DART_HOLE, 1);
  }

  private moveAlong(from: Vec3, direction: Vec3, distance: number, result: Vec3): void {
    result.x = from.x + direction.x * distance;
    result.y = from.y + direction.y * distance;
    result.z = from.z + direction.z * distance;
  }

  /** A tumbling piece of paper. */
  private addConfetti({ color, position, velocity, size, age, lifetime, spin }: Particle, secondsBack: number): void {
    const angle = spin * 6.3 + (age - secondsBack) * (6 + spin * 8);
    const facing = { x: Math.sin(angle), y: Math.cos(angle * 0.7), z: Math.cos(angle) * (spin - 0.5) * 2 + 0.01 };
    const shrink = Math.min(1, (lifetime - age) * 4);
    if (shrink <= 0) return;
    this.blobsFor(color, size, 'tile').add(this.earlier(position, velocity, secondsBack), facing, size * shrink, 1);
  }

  /** A round spot with a few smaller ones around its edge. */
  private addMark({ color, position, normal, radius, age, lifetime, seed }: PaintMark): void {
    const size = Math.min(1, age / MARK_SPREAD_TIME, (lifetime - age) / MARK_FADE_TIME);
    if (size <= 0) return;
    const discs = this.blobsFor(color, radius, 'disc');
    // Newer spots lie on top of older ones instead of cutting into them.
    const lift = 0.004 + (seed % MARK_LAYERS) * 0.004;
    // Two directions along the surface.
    const [ax, ay, az] = Math.abs(normal.y) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = normalize({ x: ay * normal.z - az * normal.y, y: az * normal.x - ax * normal.z, z: ax * normal.y - ay * normal.x });
    const v = { x: normal.y * u.z - normal.z * u.y, y: normal.z * u.x - normal.x * u.z, z: normal.x * u.y - normal.y * u.x };

    for (let i = 0; i <= MARK_DROPS; i++) {
      const drop = i > 0;
      const angle = seed * 2.4 + (i * Math.PI * 2) / MARK_DROPS;
      const reach = drop ? radius * size * (0.75 + 0.2 * Math.sin(seed + i * 5)) : 0;
      const [cos, sin] = [Math.cos(angle) * reach, Math.sin(angle) * reach];
      this.position.x = position.x + normal.x * lift + u.x * cos + v.x * sin;
      this.position.y = position.y + normal.y * lift + u.y * cos + v.y * sin;
      this.position.z = position.z + normal.z * lift + u.z * cos + v.z * sin;
      const share = drop ? 0.28 + 0.12 * Math.sin(seed * 3 + i * 7) : 0.75;
      discs.add(this.position, normal, radius * size * share, 1);
    }
  }

  private earlier(position: Vec3, velocity: Vec3, seconds: number): Vec3 {
    this.position.x = position.x - velocity.x * seconds;
    this.position.y = position.y - velocity.y * seconds;
    this.position.z = position.z - velocity.z * seconds;
    return this.position;
  }

  private blobsFor(color: ColorName, radius: number, shape: BlobShape = 'ball'): InstancedBlobs {
    const large = radius > LARGE_FROM;
    const key = `${color}:${large}:${shape}`;
    let blobs = this.blobs.get(key);
    if (!blobs) {
      blobs = new InstancedBlobs(this.device, this.root, this.style, color, shape, large ? LARGE_BASE : SMALL_BASE);
      this.blobs.set(key, blobs);
    }
    return blobs;
  }
}
