import type { ColorName } from '../style/VisualStyle';
import { copyVec, type Vec3 } from '../utils/MathUtils';
import { ObjectPool } from '../utils/ObjectPool';

const CAPACITY = 60;

export interface PaintMark {
  readonly position: Vec3;
  readonly normal: Vec3;
  color: ColorName;
  radius: number;
  age: number;
  lifetime: number;
  /** Counts up; gives each spot its own shape and layer. */
  seed: number;
}

/** Spots of paint on the scenery. Decoration only. */
export class PaintMarks {
  private readonly pool = new ObjectPool<PaintMark>(CAPACITY, () => ({
    position: { x: 0, y: 0, z: 0 },
    normal: { x: 0, y: 1, z: 0 },
    color: 'white',
    radius: 0,
    age: 0,
    lifetime: 0,
    seed: 0,
  }));

  private count = 0;

  get active(): readonly PaintMark[] {
    return this.pool.activeItems;
  }

  add(point: Vec3, normal: Vec3, color: ColorName, radius: number, lifetime: number): void {
    // The oldest one makes room, or a fresh hit would look like a miss.
    const mark = this.pool.acquire() ?? this.active.reduce((oldest, one) => (one.age > oldest.age ? one : oldest));
    copyVec(mark.position, point);
    copyVec(mark.normal, normal);
    mark.color = color;
    mark.radius = radius;
    mark.age = 0;
    mark.lifetime = lifetime;
    mark.seed = this.count++;
  }

  step(dt: number): void {
    this.pool.update((mark) => (mark.age += dt) < mark.lifetime);
  }

  clear(): void {
    this.pool.update(() => false);
  }
}
