import * as pc from 'playcanvas';
import { createBalloon, createDuck } from '../models/toys';
import type { VisualStyle } from '../style/VisualStyle';
import { clamp, lerp, springy, type Vec3 } from '../utils/MathUtils';
import type { Target } from './Target';

const APPEAR_TIME = 0.45;
const FALL_TIME = 0.25;
const WOBBLE_TIME = 0.4;
/** Degrees. Falls away from the side it faces. */
const FALLEN_ANGLE = -88;
/** Keeps a duck that lies on its back above the ground. */
const FALLEN_LIFT = 0.4;

/** Shows one target. Reads its state, never changes it. */
export class TargetView {
  private readonly root = new pc.Entity('target');
  private readonly toy: pc.Entity;
  private readonly at: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(
    parent: pc.Entity,
    style: VisualStyle,
    private readonly target: Target,
  ) {
    const { kind, color, yaw } = target.placement;
    this.toy = kind === 'balloon' ? createBalloon(style, color) : createDuck(style, color);
    this.root.addChild(this.toy);
    if (kind === 'duck') {
      const stand = style.cylinder(0.5, 0.08, 'wood', { grounded: true });
      stand.setLocalPosition(0, 0.04, 0);
      this.root.addChild(stand);
    }
    this.root.setLocalEulerAngles(0, yaw ?? 0, 0);
    parent.addChild(this.root);
  }

  render(secondsBack: number): void {
    const { x, y, z } = this.target.position(this.at, secondsBack);
    this.root.setLocalPosition(x, y, z);
    if (this.target.placement.kind === 'balloon') this.renderBalloon();
    else this.renderDuck();
  }

  private renderBalloon(): void {
    const { target, toy } = this;
    toy.enabled = !target.isDown;
    // Swells with every hit until it pops.
    const swell = 1 + 0.4 * target.soaked;
    const wide = 1 + 0.12 * this.wobble();
    const appear = Math.max(0.01, springy(clamp(target.sinceChange / APPEAR_TIME, 0, 1)));
    toy.setLocalScale(appear * swell * wide, (appear * swell) / wide, appear * swell * wide);
  }

  private renderDuck(): void {
    const { target, toy } = this;
    const fallen = target.isDown
      ? clamp(target.sinceChange / FALL_TIME, 0, 1) ** 2
      : 1 - springy(clamp(target.sinceChange / APPEAR_TIME, 0, 1));
    toy.setLocalPosition(0, lerp(0.08, FALLEN_LIFT, Math.max(0, fallen)), 0);
    toy.setLocalEulerAngles(FALLEN_ANGLE * fallen + 10 * this.wobble(), 0, 0);
  }

  /** Swings between -1 and 1 and dies out after a hit. */
  private wobble(): number {
    const { sinceHit } = this.target;
    if (sinceHit >= WOBBLE_TIME) return 0;
    return Math.sin(sinceHit * 40) * (1 - sinceHit / WOBBLE_TIME);
  }
}
