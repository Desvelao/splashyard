import type { Hit, HitRegistry } from '../combat/Hittable';
import type { HitBody, PhysicsWorld } from '../physics/PhysicsWorld';
import type { Vec3 } from '../utils/MathUtils';
import { Target, type TargetState } from './Target';
import type { TargetPlacement } from './TargetConfig';

/** Owns all targets and keeps their hit shapes in step with them. */
export class TargetManager {
  readonly targets: readonly Target[];
  private readonly bodies: readonly HitBody[];
  private readonly position: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(
    placements: readonly TargetPlacement[],
    physics: PhysicsWorld,
    registry: HitRegistry,
    onDown: (target: Target, hit: Hit) => void,
  ) {
    this.targets = placements.map((placement) => new Target(placement, onDown));
    this.bodies = this.targets.map((target) => {
      const { radius, height } = target.config.hitShape;
      const body = physics.createHitBody(radius, height, target.centre(this.position));
      registry.set(body.id, target);
      return body;
    });
  }

  step(dt: number): void {
    for (const target of this.targets) target.step(dt);
    this.updateBodies();
  }

  reset(): void {
    for (const target of this.targets) target.reset();
    this.updateBodies();
  }

  /** Takes over what the game server says about some targets, `age` seconds ago. */
  restore(states: readonly TargetState[], age: number): void {
    for (const state of states) this.targets[state[0]]?.restore(state, age);
    this.updateBodies();
  }

  private updateBodies(): void {
    this.targets.forEach((target, i) => {
      const body = this.bodies[i]!;
      body.setEnabled(!target.isDown);
      if (target.placement.motion) body.moveTo(target.centre(this.position));
    });
  }
}
