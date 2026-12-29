import * as pc from 'playcanvas';
import type { ColorName, VisualStyle } from '../style/VisualStyle';

/** Toys built from style shapes, so each one follows the active look. */

export function place(parent: pc.Entity, child: pc.Entity, x: number, y: number, z: number): pc.Entity {
  child.setLocalPosition(x, y, z);
  parent.addChild(child);
  return child;
}

/** A raised deck with a ramp slide on +x and steps on -x. Origin at ground level. */
export function createSlide(style: VisualStyle): pc.Entity {
  const root = new pc.Entity('slide');
  const height = 1.6;
  place(root, style.box([1.8, 0.25, 1.8], 'toyYellow'), 0, height, 0);
  for (const x of [-0.75, 0.75]) {
    for (const z of [-0.75, 0.75]) {
      place(root, style.cylinder(0.1, height, 'toyBlue', { grounded: true }), x, height / 2, z);
      place(root, style.cylinder(0.07, 0.9, 'toyBlue'), x, height + 0.55, z);
    }
  }
  place(root, style.cone(1.4, 0.8, 'toyRed'), 0, height + 1.4, 0);

  const run = 2.6;
  const length = Math.hypot(run, height);
  const angle = (-Math.atan2(height, run) * 180) / Math.PI;
  const ramp = place(root, new pc.Entity('ramp'), 0.9 + run / 2, height / 2, 0);
  ramp.setLocalEulerAngles(0, 0, angle);
  place(ramp, style.box([length, 0.1, 0.9], 'toyRed'), 0, 0, 0);
  for (const z of [-0.5, 0.5]) place(ramp, style.box([length, 0.28, 0.1], 'toyOrange'), 0, 0.1, z);

  for (let i = 1; i <= 4; i++) {
    place(root, style.box([0.35, 0.14, 1], 'toyGreen'), -0.9 - (5 - i) * 0.3, (height / 5) * i, 0);
  }
  return root;
}

/** Origin at the centre of the balloon. */
export function createBalloon(style: VisualStyle, color: ColorName): pc.Entity {
  const root = new pc.Entity('balloon');
  place(root, style.sphere(0.35, color), 0, 0, 0).setLocalScale(1, 1.2, 1);
  place(root, style.cone(0.08, 0.12, color), 0, -0.45, 0);
  place(root, style.cylinder(0.008, 0.8, 'white', { outline: false }), 0, -0.9, 0);
  return root;
}

/** A rubber duck facing +z, origin at its base. */
export function createDuck(style: VisualStyle, color: ColorName = 'toyYellow'): pc.Entity {
  const root = new pc.Entity('duck');
  place(root, style.sphere(0.4, color), 0, 0.32, 0).setLocalScale(1, 0.8, 1.25);
  place(root, style.sphere(0.25, color), 0, 0.78, 0.26);
  place(root, style.cone(0.11, 0.22, 'toyOrange'), 0, 0.74, 0.55).setLocalEulerAngles(90, 0, 0);
  for (const x of [-0.11, 0.11]) place(root, style.sphere(0.045, 'black', { outline: false }), x, 0.85, 0.47);
  return root;
}
