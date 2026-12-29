import type Rapier from '@dimforge/rapier3d-compat';
import type { RayHit } from '../weapons/Projectile';
import { DEG_TO_RAD, normalize, type Quat, type Triple, type Vec3 } from '../utils/MathUtils';

/** Filled by `loadPhysics`. A large download, so the menu does not wait for it. */
let RAPIER: typeof Rapier;
let loading: Promise<void> | null = null;

/** Can be called early, to have the engine ready for the first map. */
export function loadPhysics(): Promise<void> {
  loading ??= import('@dimforge/rapier3d-compat')
    .then(async ({ default: engine }) => {
      await engine.init();
      RAPIER = engine;
    })
    .catch((error: unknown) => {
      loading = null;
      throw error;
    });
  return loading;
}

const NO_ROTATION: Quat = { x: 0, y: 0, z: 0, w: 1 };

/** Collision groups. */
const SOLID = 0x1;
const BARRIER = 0x2;
const CHARACTER = 0x4;
const TARGET = 0x8;
const EVERYTHING = 0xffff;
/** Rapier packs "what I am" and "what I touch" into one number. */
const groups = (member: number, touches: number): number => ((member << 16) | touches) >>> 0;

/** Gap the character keeps from surfaces, for numerical stability. */
const SKIN = 0.02;
/** Rapier's default (0.0001) lets a walking character stall for a step now and then. */
const NORMAL_NUDGE = 0.001;
const MAX_STEP_HEIGHT = 0.3;
const MIN_STEP_WIDTH = 0.2;
const SNAP_DISTANCE = 0.3;
const MAX_SLOPE_DEGREES = 45;

/** A capsule that slides along solid objects. Positions are at its feet. */
export interface CharacterBody {
  readonly position: Readonly<Vec3>;
  /** Moves as far as obstacles allow. Returns the actual displacement. */
  move(delta: Vec3): { moved: Vec3; grounded: boolean };
  teleport(position: Vec3): void;
  remove(): void;
}

/** A movable shape that shots can hit and characters walk through. */
export interface HitBody {
  /** The same number as `bodyId` of a ray hit. */
  readonly id: number;
  moveTo(centre: Vec3): void;
  setEnabled(enabled: boolean): void;
  remove(): void;
}

/** Thin wrapper so that game code does not depend on Rapier directly. */
export class PhysicsWorld {
  private readonly world: Rapier.World;
  private readonly ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });

  private constructor() {
    // Characters apply their own gravity, and nothing else falls yet.
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  }

  static async create(): Promise<PhysicsWorld> {
    await loadPhysics();
    return new PhysicsWorld();
  }

  addBox(size: Triple, position: Triple, rotation: Quat = NO_ROTATION): void {
    this.addStatic(RAPIER.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2), position, rotation);
  }

  addCylinder(radius: number, height: number, position: Triple, rotation: Quat = NO_ROTATION): void {
    this.addStatic(RAPIER.ColliderDesc.cylinder(height / 2, radius), position, rotation);
  }

  addSphere(radius: number, position: Triple): void {
    this.addStatic(RAPIER.ColliderDesc.ball(radius), position, NO_ROTATION);
  }

  addCone(radius: number, height: number, position: Triple, rotation: Quat = NO_ROTATION): void {
    this.addStatic(RAPIER.ColliderDesc.cone(height / 2, radius), position, rotation);
  }

  /** An invisible wall that stops characters but lets projectiles through. */
  addBarrier(size: Triple, position: Triple): void {
    const desc = RAPIER.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2);
    this.addStatic(desc, position, NO_ROTATION, BARRIER);
  }

  /** A surface such as water, which shots hit and characters go through. */
  addShotBox(size: Triple, position: Triple): void {
    const desc = RAPIER.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2);
    this.addStatic(desc, position, NO_ROTATION, TARGET);
  }

  /** An upright capsule; a ball if the height is not larger than its width. */
  createHitBody(radius: number, height: number, centre: Vec3): HitBody {
    const straight = height / 2 - radius;
    const desc = straight > 0 ? RAPIER.ColliderDesc.capsule(straight, radius) : RAPIER.ColliderDesc.ball(radius);
    const collider = this.world.createCollider(
      desc.setTranslation(centre.x, centre.y, centre.z).setCollisionGroups(groups(TARGET, EVERYTHING)),
    );
    return {
      id: collider.handle,
      moveTo: (to) => collider.setTranslation(to),
      setEnabled: (enabled) => {
        if (collider.isEnabled() !== enabled) collider.setEnabled(enabled);
      },
      remove: () => this.world.removeCollider(collider, false),
    };
  }

  /** First solid surface or target between two points. Ignores characters and barriers. */
  readonly rayCast = (from: Vec3, to: Vec3, ignoreBodyId?: number): RayHit | null => {
    const { ray } = this;
    const [dx, dy, dz] = [to.x - from.x, to.y - from.y, to.z - from.z];
    ray.origin = from;
    ray.dir = { x: dx, y: dy, z: dz };
    const ignored = ignoreBodyId === undefined ? undefined : this.world.getCollider(ignoreBodyId);
    const hit = this.world.castRayAndGetNormal(ray, 1, true, undefined, groups(EVERYTHING, SOLID | TARGET), ignored);
    if (!hit) return null;
    const t = hit.timeOfImpact;
    // A ray that starts inside something has no surface normal: send the splash back.
    const inside = t === 0;
    return {
      point: { x: from.x + dx * t, y: from.y + dy * t, z: from.z + dz * t },
      normal: inside ? normalize({ x: -dx, y: -dy, z: -dz }) : hit.normal,
      bodyId: hit.collider.handle,
    };
  };

  /** True when no scenery lies between two points. Targets and characters do not count. */
  readonly isClear = (from: Vec3, to: Vec3): boolean => {
    this.ray.origin = from;
    this.ray.dir = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
    return this.world.castRay(this.ray, 1, true, undefined, groups(EVERYTHING, SOLID)) === null;
  };

  /** Height of the scenery just below a point, or null if there is none or the point is inside it. */
  readonly groundBelow = (from: Vec3, reach: number): number | null => {
    this.ray.origin = from;
    this.ray.dir = { x: 0, y: -reach, z: 0 };
    const hit = this.world.castRay(this.ray, 1, true, undefined, groups(EVERYTHING, SOLID));
    return hit && hit.timeOfImpact > 0 ? from.y - reach * hit.timeOfImpact : null;
  };

  createCharacter(radius: number, height: number, feet: Vec3): CharacterBody {
    const centre = height / 2;
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(centre - radius, radius).setTranslation(feet.x, feet.y + centre, feet.z)
        .setCollisionGroups(groups(CHARACTER, EVERYTHING)),
    );
    const controller = this.world.createCharacterController(SKIN);
    controller.setNormalNudgeFactor(NORMAL_NUDGE);
    controller.enableAutostep(MAX_STEP_HEIGHT, MIN_STEP_WIDTH, false);
    controller.enableSnapToGround(SNAP_DISTANCE);
    controller.setMaxSlopeClimbAngle(MAX_SLOPE_DEGREES * DEG_TO_RAD);
    controller.setMinSlopeSlideAngle(MAX_SLOPE_DEGREES * DEG_TO_RAD);

    const position = { x: feet.x, y: feet.y, z: feet.z };
    const teleport = (to: Vec3): void => {
      position.x = to.x;
      position.y = to.y;
      position.z = to.z;
      collider.setTranslation({ x: to.x, y: to.y + centre, z: to.z });
    };
    return {
      position,
      teleport,
      remove: () => {
        this.world.removeCharacterController(controller);
        this.world.removeCollider(collider, false);
      },
      move(delta) {
        controller.computeColliderMovement(collider, delta, undefined, groups(CHARACTER, SOLID | BARRIER));
        const moved = controller.computedMovement();
        teleport({ x: position.x + moved.x, y: position.y + moved.y, z: position.z + moved.z });
        return { moved, grounded: controller.computedGrounded() };
      },
    };
  }

  /** Frees the memory of the physics engine. The world cannot be used afterwards. */
  dispose(): void {
    this.world.free();
  }

  /** Must run once per simulation step: it also makes new colliders visible to queries. */
  step(dt: number): void {
    this.world.timestep = dt;
    this.world.step();
  }

  private addStatic(desc: Rapier.ColliderDesc, [x, y, z]: Triple, rotation: Quat, member = SOLID): void {
    desc.setTranslation(x, y, z).setRotation(rotation).setCollisionGroups(groups(member, EVERYTHING));
    this.world.createCollider(desc);
  }
}
