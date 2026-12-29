import { clamp } from '../utils/MathUtils';

export interface ViewMotionInput {
  /** Height of the player's feet. */
  height: number;
  grounded: boolean;
  speed: number;
  verticalSpeed: number;
  yaw: number;
  pitch: number;
}

/** Angle per metre walked. */
const BOB_RATE = 2.6;
const BOB_HEIGHT = 0.035;
/** Height changes in one frame that count as a step up or down, in metres. */
const STEP_MIN = 0.06;
const STEP_MAX = 0.45;
const STEP_SETTLE = 14;
const LANDING_SETTLE = 9;
const SWAY_SETTLE = 10;
const SWAY_LIMIT = 6;

/** Small camera and weapon movements that make walking, landing and turning feel alive. */
export class ViewMotion {
  /** Added to the height of the camera, in metres. */
  eyeOffset = 0;
  /** Weapon offset in the hand's own units. */
  weaponX = 0;
  weaponY = 0;
  /** Weapon rotation lagging behind the view, in degrees. */
  swayYaw = 0;
  swayPitch = 0;
  private walked = 0;
  private stepOffset = 0;
  private dip = 0;
  private strength = 0;
  private last: ViewMotionInput | null = null;

  /** With `lively` off, only the smoothing of steps remains. */
  update(input: ViewMotionInput, lively: boolean, dt: number): void {
    const { last } = this;
    this.last = { ...input };
    if (!last || dt <= 0) return;

    const rise = input.height - last.height;
    if (input.grounded && last.grounded && Math.abs(rise) > STEP_MIN && Math.abs(rise) < STEP_MAX) {
      this.stepOffset -= rise;
    }
    if (input.grounded && !last.grounded) this.dip = clamp(-last.verticalSpeed * 0.012, 0, 0.12);
    this.stepOffset *= Math.exp(-STEP_SETTLE * dt);
    this.dip *= Math.exp(-LANDING_SETTLE * dt);

    const walking = lively && input.grounded ? clamp(input.speed / 5, 0, 1.4) : 0;
    this.strength += (walking - this.strength) * Math.min(1, dt * 8);
    this.walked += input.speed * dt;
    const phase = this.walked * BOB_RATE;
    const bob = Math.sin(phase * 2) * BOB_HEIGHT * this.strength;

    this.eyeOffset = this.stepOffset + (lively ? bob - this.dip : 0);
    this.weaponX = Math.cos(phase) * 0.006 * this.strength;
    this.weaponY = (Math.abs(Math.sin(phase)) * 0.008 - 0.004) * this.strength - (lively ? this.dip * 0.25 : 0);

    // The short way round, also when the angle jumps from 180 to -180.
    const turn = ((input.yaw - last.yaw + 540) % 360) - 180;
    const settle = Math.exp(-SWAY_SETTLE * dt);
    const lag = lively ? 0.25 : 0;
    this.swayYaw = clamp((this.swayYaw - turn * lag) * settle, -SWAY_LIMIT, SWAY_LIMIT);
    this.swayPitch = clamp((this.swayPitch - (input.pitch - last.pitch) * lag) * settle, -SWAY_LIMIT, SWAY_LIMIT);
  }

  /** Call after a teleport, so that the jump is not smoothed. */
  reset(): void {
    this.last = null;
    this.stepOffset = this.dip = this.strength = 0;
    this.eyeOffset = this.weaponX = this.weaponY = this.swayYaw = this.swayPitch = 0;
  }
}
