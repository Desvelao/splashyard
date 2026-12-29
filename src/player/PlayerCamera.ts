import type * as pc from 'playcanvas';
import { clamp, type Vec3 } from '../utils/MathUtils';

export const MAX_PITCH = 85;

/** View direction in degrees. Positive pitch looks up. */
export class PlayerCamera {
  private yawDegrees = 0;
  private pitchDegrees = 0;

  /** Sensitivity is in degrees per pixel of mouse movement. */
  constructor(private readonly sensitivity: number) {}

  get yaw(): number {
    return this.yawDegrees;
  }

  get pitch(): number {
    return this.pitchDegrees;
  }

  look(mouseX: number, mouseY: number): void {
    this.set(this.yawDegrees - mouseX * this.sensitivity, this.pitchDegrees - mouseY * this.sensitivity);
  }

  set(yaw: number, pitch: number): void {
    this.yawDegrees = yaw % 360;
    this.pitchDegrees = clamp(pitch, -MAX_PITCH, MAX_PITCH);
  }

  apply(entity: pc.Entity, eye: Vec3): void {
    entity.setPosition(eye.x, eye.y, eye.z);
    entity.setEulerAngles(this.pitchDegrees, this.yawDegrees, 0);
  }
}
