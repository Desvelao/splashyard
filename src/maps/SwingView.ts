import * as pc from 'playcanvas';
import { place } from '../models/toys';
import type { VisualStyle } from '../style/VisualStyle';
import type { Swing } from './MapConfig';

const SWING_ANGLE = 22;
const SWING_SPEED = 2.1;

/** A swing that moves gently in the wind. */
export class SwingView {
  private readonly pivot = new pc.Entity('swing');
  private time: number;

  constructor(root: pc.Entity, style: VisualStyle, { position, length, color }: Swing) {
    // Different starting points keep neighbours out of step.
    this.time = position[2] * 1.7;
    place(root, this.pivot, ...position);
    for (const z of [-0.3, 0.3]) {
      place(this.pivot, style.cylinder(0.018, length, 'white', { outline: false }), 0, -length / 2, z);
    }
    place(this.pivot, style.box([0.34, 0.08, 0.8], color), 0, -length, 0);
  }

  render(frameTime: number): void {
    this.time += frameTime;
    this.pivot.setLocalEulerAngles(0, 0, SWING_ANGLE * Math.sin(this.time * SWING_SPEED));
  }
}
