import * as pc from 'playcanvas';
import type { Pose } from '../../characters/pose';
import type { ColorName, ShapeOptions, VisualStyle } from '../../style/VisualStyle';

/** Joints, in metres above the ground. */
const HIP = 0.36;
const SHOULDER = 0.8;
const NECK = 0.96;
/** Middle of the head above the neck. */
const HEAD = 0.22;
/** Parts that are switched off shrink to this size, because hiding them would rebuild the merged mesh. */
const HIDDEN = 0.0001;

const PLAIN: ShapeOptions = { outline: false };

export type Triple3 = readonly [x: number, y: number, z: number];

interface Placement {
  scale?: Triple3;
  /** Euler angles in degrees. */
  turn?: Triple3;
}

/**
 * A toy character with movable limbs, facing -z, with its origin between the
 * feet. Costumes add parts to it. Everything here is only for show.
 */
export class Figure {
  readonly root = new pc.Entity('figure');
  /** Moves up and down with every step. */
  private readonly frame = new pc.Entity('frame');
  readonly torso = new pc.Entity('torso');
  readonly head = new pc.Entity('head');
  readonly arms: readonly [pc.Entity, pc.Entity];
  readonly legs: readonly [pc.Entity, pc.Entity];
  /** A tail, cape or pair of wings hangs here and swings. */
  readonly tail = new pc.Entity('tail');
  /** Where a weapon is held. */
  readonly hands = new pc.Entity('hands');
  private readonly eyes: pc.Entity[] = [];
  /** Half of the angle by which wings open, or 0 for a tail or cape. */
  tailKind: 'tail' | 'cape' | 'wings' = 'tail';

  /** Makes shapes with the thin edges that suit a character. */
  readonly style: ShapeMaker;

  constructor(
    style: VisualStyle,
    readonly main: ColorName,
  ) {
    this.style = withThinEdges(style);
    this.root.addChild(this.frame);
    attach(this.frame, this.torso, [0, HIP, 0]);
    attach(this.torso, this.head, [0, NECK - HIP, 0]);
    attach(this.torso, this.hands, [0, 0.7 - HIP, -0.4]);
    const limb = (parent: pc.Entity, x: number, y: number): pc.Entity => attach(parent, new pc.Entity('limb'), [x, y, 0]);
    this.arms = [limb(this.torso, -0.33, SHOULDER - HIP), limb(this.torso, 0.33, SHOULDER - HIP)];
    this.legs = [limb(this.frame, -0.15, HIP), limb(this.frame, 0.15, HIP)];
    this.torso.addChild(this.tail);
  }

  /** Adds a part to the body. Heights are measured from the ground. */
  onBody(part: pc.Entity, [x, y, z]: Triple3, placement?: Placement): pc.Entity {
    return attach(this.torso, part, [x, y - HIP, z], placement);
  }

  /** Adds a part to the head, measured from its middle. */
  onHead(part: pc.Entity, [x, y, z]: Triple3, placement?: Placement): pc.Entity {
    return attach(this.head, part, [x, y + HEAD, z], placement);
  }

  /** Adds a part that hangs from a point of the body and swings. */
  onTail(part: pc.Entity, position: Triple3, placement?: Placement): pc.Entity {
    return attach(this.tail, part, position, placement);
  }

  hangTailAt([x, y, z]: Triple3, kind: 'tail' | 'cape' | 'wings'): void {
    this.tail.setLocalPosition(x, y - HIP, z);
    this.tailKind = kind;
  }

  buildBody(): void {
    const { style, main } = this;
    this.onBody(style.sphere(0.34, main), [0, 0.64, 0], { scale: [1, 1.08, 0.92] });
  }

  buildLimbs(sleeve: ColorName, glove: ColorName, leg: ColorName, shoe: ColorName): void {
    const { style } = this;
    for (const arm of this.arms) {
      attach(arm, style.sphere(0.1, sleeve), [0, -0.13, 0], { scale: [1, 1.9, 1] });
      attach(arm, style.sphere(0.09, glove), [0, -0.34, 0]);
    }
    for (const hip of this.legs) {
      attach(hip, style.cylinder(0.095, 0.24, leg), [0, -0.12, 0]);
      attach(hip, style.sphere(0.13, shoe), [0, -0.27, -0.04], { scale: [1, 0.7, 1.4] });
    }
  }

  /** A friendly face. `eyeColor` suits dark or light faces. */
  buildHead(skin: ColorName = 'sand'): void {
    this.onHead(this.style.sphere(0.3, skin), [0, 0, 0]);
    this.buildFace();
  }

  buildFace(eyeColor: ColorName = 'black'): void {
    const { style } = this;
    for (const side of [-1, 1]) {
      const eye = new pc.Entity('eye');
      this.onHead(eye, [side * 0.11, 0.05, -0.265]);
      attach(eye, style.sphere(0.05, eyeColor, PLAIN), [0, 0, 0], { scale: [0.9, 1.25, 0.7] });
      attach(eye, style.sphere(0.017, 'white', PLAIN), [-0.012, 0.024, -0.032]);
      this.eyes.push(eye);
      this.onHead(style.sphere(0.045, 'pink', PLAIN), [side * 0.185, -0.055, -0.215], { scale: [1, 0.7, 0.5] });
    }
    // An open smile: a dark mouth with a tongue.
    this.onHead(style.sphere(0.065, eyeColor === 'black' ? 'black' : eyeColor, PLAIN), [0, -0.085, -0.262], {
      scale: [1.15, 0.6, 0.5],
    });
    if (eyeColor === 'black') {
      this.onHead(style.sphere(0.035, 'toyRed', PLAIN), [0, -0.1, -0.283], { scale: [1.2, 0.5, 0.5] });
    }
  }

  apply(pose: Pose): void {
    this.frame.setLocalPosition(0, pose.bodyLift, 0);
    this.torso.setLocalEulerAngles(-pose.bodyLean, 0, pose.bodyRoll);
    const width = 1 / Math.sqrt(pose.squash);
    this.torso.setLocalScale(width, pose.squash, width);
    this.head.setLocalEulerAngles(pose.headTilt, pose.headTurn, 0);
    [-1, 1].forEach((side, i) => {
      this.legs[i]!.setLocalEulerAngles(pose.legs[i]!, 0, 0);
      this.arms[i]!.setLocalEulerAngles(pose.arms[i]!, side * pose.armTurn, side * pose.armSpread[i]!);
    });
    switch (this.tailKind) {
      case 'tail':
        this.tail.setLocalEulerAngles(0, pose.tail, 0);
        break;
      case 'cape':
        this.tail.setLocalEulerAngles(-12 - pose.bodyLean * 2 - Math.abs(pose.tail) * 0.4, 0, 0);
        break;
      case 'wings':
        this.tail.setLocalScale(1 - Math.abs(pose.tail) * 0.012, 1, 1);
    }
    for (const eye of this.eyes) eye.setLocalScale(1, Math.max(0.08, pose.eyes), 1);
  }
}

type ShapeMaker = Pick<VisualStyle, 'box' | 'sphere' | 'cylinder' | 'cone'>;

function withThinEdges(style: VisualStyle): ShapeMaker {
  const thin = (options?: ShapeOptions): ShapeOptions => ({ detail: true, ...options });
  return {
    box: (size, color, options) => style.box(size, color, thin(options)),
    sphere: (radius, color, options) => style.sphere(radius, color, thin(options)),
    cylinder: (radius, height, color, options) => style.cylinder(radius, height, color, thin(options)),
    cone: (radius, height, color, options) => style.cone(radius, height, color, thin(options)),
  };
}

export function attach(
  parent: pc.Entity,
  part: pc.Entity,
  position: Triple3,
  { scale, turn }: Placement = {},
): pc.Entity {
  part.setLocalPosition(...position);
  if (scale) part.setLocalScale(...scale);
  if (turn) part.setLocalEulerAngles(...turn);
  parent.addChild(part);
  return part;
}

/** Shows or hides a part without changing which parts exist. */
export function setShown(part: pc.Entity, shown: boolean): void {
  const size = shown ? 1 : HIDDEN;
  if (part.getLocalScale().x !== size) part.setLocalScale(size, size, size);
}
