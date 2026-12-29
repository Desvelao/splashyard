import * as pc from 'playcanvas';
import { attach } from '../models/figures/Figure';
import type { ColorName, VisualStyle } from '../style/VisualStyle';

const COLORS: readonly ColorName[] = ['toyYellow', 'pink', 'white', 'toyOrange', 'toyPurple'];
const FLAP_SPEED = 16;

/** A butterfly that wanders around a spot. Decoration only. */
export class ButterflyView {
  private readonly root = new pc.Entity('butterfly');
  private readonly wings: readonly pc.Entity[];
  private time: number;

  constructor(
    parent: pc.Entity,
    style: VisualStyle,
    private readonly home: readonly [x: number, z: number],
    index: number,
  ) {
    this.time = index * 13;
    const color = COLORS[index % COLORS.length]!;
    const plain = { effect: true, outline: false };
    attach(this.root, style.sphere(0.02, 'black', plain), [0, 0, 0], { scale: [1, 1, 3] });
    this.wings = [-1, 1].map((side) => {
      const wing = attach(this.root, new pc.Entity('wing'), [0, 0, 0]);
      attach(wing, style.sphere(0.075, color, plain), [side * 0.07, 0, -0.02], { scale: [1, 0.08, 0.9] });
      attach(wing, style.sphere(0.05, color, plain), [side * 0.05, 0, 0.06], { scale: [1, 0.08, 0.9] });
      return wing;
    });
    parent.addChild(this.root);
  }

  setVisible(visible: boolean): void {
    this.root.enabled = visible;
  }

  render(frameTime: number): void {
    this.time += frameTime;
    const t = this.time;
    // Two slow circles on top of each other make a wandering path.
    const x = Math.sin(t * 0.31) * 3 + Math.sin(t * 0.83) * 1.1;
    const z = Math.cos(t * 0.27) * 3 + Math.cos(t * 0.71) * 1.1;
    const [vx, vz] = [Math.cos(t * 0.31) * 0.93 + Math.cos(t * 0.83) * 0.91, -Math.sin(t * 0.27) * 0.81 - Math.sin(t * 0.71) * 0.78];
    this.root.setLocalPosition(this.home[0] + x, 1.3 + Math.sin(t * 1.3) * 0.35, this.home[1] + z);
    this.root.setLocalEulerAngles(0, Math.atan2(-vx, -vz) * pc.math.RAD_TO_DEG, 0);
    const flap = 20 + Math.sin(t * FLAP_SPEED) * 45;
    this.wings[0]!.setLocalEulerAngles(0, 0, -flap);
    this.wings[1]!.setLocalEulerAngles(0, 0, flap);
  }
}
