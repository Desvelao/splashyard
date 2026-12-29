import * as pc from 'playcanvas';
import { bandPose, SLING } from '../weapons/slingMotion';
import type { LiquidShape } from '../style/liquidGeometry';
import type { ColorName, Liquid, ShapeOptions, VisualStyle } from '../style/VisualStyle';
import { attach } from './figures/Figure';
import { DART_TUBES } from '../weapons/reloadMotion';
import { PAINT_POTS } from '../weapons/weapons/PaintBlaster';

/**
 * Toy weapons, pointing along -z. All are about as long as the water gun, with
 * the tip near (0, 0.01, -0.39), so they share one muzzle position.
 */

type Position = readonly [x: number, y: number, z: number];

/** Tag of the parts that move during a refill. */
export const MOVING_PART = 'moving-part';

/** The liquid is a little smaller than its container. */
const WALL = 0.93;

/** A container for liquid, shown as a solid shape or clear with a level. */
class Tank {
  private fill = 1;

  constructor(
    /** As in weapons/reloadMotion.ts. */
    readonly name: string,
    private readonly solid: pc.Entity,
    private readonly clear: pc.Entity,
    private readonly liquid: Liquid,
    /** The lowest level that the rest of the weapon does not hide. */
    private readonly floor: number,
  ) {
    this.showLevel(true);
  }

  /** From 0 to 1. */
  setFill(fill: number): void {
    if (fill === this.fill) return;
    this.fill = fill;
    this.liquid.setFill(fill > 0 ? this.floor + (1 - this.floor) * fill : 0);
  }

  showLevel(shown: boolean): void {
    this.solid.enabled = !shown;
    this.clear.enabled = shown;
  }
}

const TANKS = new WeakMap<pc.Entity, readonly Tank[]>();

/** The tanks of a `held` model. Those that are listed last empty first. */
export function tanksOf(weapon: pc.Entity): readonly Tank[] {
  return TANKS.get(weapon) ?? [];
}

/** Everything that only shows how much is left, apart from tanks. */
const SPARES = 'spares';

/** Lets a `held` model show how much is left, or not. */
export function showLevels(weapon: pc.Entity, shown: boolean): void {
  for (const tank of tanksOf(weapon)) tank.showLevel(shown);
  const spares = weapon.findByName(SPARES);
  if (spares) (spares as pc.Entity).enabled = shown;
}

/** Where the strings of the spare balloons meet, and the balloons, the one that is thrown last first. */
const KNOT: Position = [0.06, -0.13, -0.05];
const BUNCH: readonly Position[] = [
  [0.165, -0.12, -0.02], [0.245, -0.1, -0.03], [0.205, -0.035, -0.05],
];

/** Shorthand for building a model from small parts. */
class Builder {
  readonly root: pc.Entity;

  constructor(
    name: string,
    private readonly style: VisualStyle,
    private readonly options: ShapeOptions,
    /** Where the root is within the whole model. */
    private readonly origin: Position = [0, 0, 0],
    readonly tanks: Tank[] = [],
  ) {
    this.root = new pc.Entity(name);
  }

  box(size: Position, color: ColorName, at: Position, turn?: Position): this {
    return this.add(this.style.box(size, color, this.options), at, { turn });
  }

  ball(radius: number, color: ColorName, at: Position, scale?: Position): this {
    return this.add(this.style.sphere(radius, color, this.options), at, { scale });
  }

  /** A cylinder along z. */
  tube(radius: number, length: number, color: ColorName, at: Position): this {
    return this.add(this.style.cylinder(radius, length, color, this.options), at, { turn: [90, 0, 0] });
  }

  post(radius: number, height: number, color: ColorName, at: Position, turn?: Position): this {
    return this.add(this.style.cylinder(radius, height, color, this.options), at, { turn });
  }

  cone(radius: number, height: number, color: ColorName, at: Position, turn?: Position): this {
    return this.add(this.style.cone(radius, height, color, this.options), at, { turn });
  }

  /** Holds liquid whose level can be seen in the first-person view. Elsewhere it is a solid shape. */
  tank(name: string, shape: LiquidShape, color: ColorName, at: Position, floor: number, scale?: Position): this {
    const { style, options } = this;
    const { radius } = shape;
    const body = (bodyColor: ColorName, bodyOptions: ShapeOptions): pc.Entity =>
      shape.type === 'ball'
        ? style.sphere(radius, bodyColor, bodyOptions)
        : style.cylinder(radius, shape.height, bodyColor, bodyOptions);
    const solid = body(color, options);
    if (!options.held) return this.add(solid, at, { scale });

    const clear = new pc.Entity('clear');
    attach(clear, body('bubble', { ...options, inside: true }), [0, 0, 0]);
    const liquid = style.liquid(shape, color, options);
    attach(clear, liquid.entity, [0, 0, 0], { scale: [WALL, WALL, WALL] });
    if (shape.type === 'ball') {
      // A reflection on the wall that faces the player.
      const shine = style.sphere(radius * 0.16, 'white', { ...options, outline: false });
      attach(clear, shine, [radius * -0.56, radius * 0.56, radius * 0.56]);
    }
    this.tanks.push(new Tank(name, solid, clear, liquid, floor));
    return this.add(solid, at, { scale }).add(clear, at, { scale });
  }

  grip(color: ColorName, trigger: ColorName): this {
    return this.box([0.06, 0.17, 0.08], color, [0, -0.12, 0.1], [-15, 0, 0])
      .box([0.02, 0.05, 0.025], trigger, [0, -0.075, 0.02], [20, 0, 0])
      .box([0.025, 0.018, 0.1], color, [0, -0.108, 0.02]);
  }

  /**
   * Shapes that move together during a refill; see weapons/reloadMotion.ts.
   * They turn and grow around the pivot, but are placed like all other shapes.
   */
  part(name: string, pivot: Position, build: Model): this {
    const { root } = build(new Builder(name, this.style, this.options, pivot, this.tanks));
    root.tags.add(MOVING_PART);
    attach(this.root, root, pivot);
    return this;
  }

  /** Shapes under a common name. They do not move by themselves. */
  group(name: string, build: Model): this {
    const { root } = build(new Builder(name, this.style, this.options, this.origin, this.tanks));
    this.root.addChild(root);
    return this;
  }

  /** A strip of rubber from the fork to the pouch. */
  band(side: number): this {
    const { x, z, turn, length } = bandPose(side, 0);
    const band = this.style.box([0.012, 0.022, length], 'toyRed', this.options);
    band.name = `band${side}`;
    return this.add(band, [x, SLING.bandY, z], { turn: [0, turn, 0] });
  }

  /** A clear tube on the handle with spare balls, the first at the bottom. Only in the first-person view. */
  spareBalls(): this {
    if (!this.options.held) return this;
    const { style, options } = this;
    // Just clear of the joint of the fork behind it.
    const [x, bottom, z] = [0, -0.143, -0.128];
    const [radius, count] = [0.021, 4];
    const height = radius * 2 * count + 0.008;
    return this.group(SPARES, (tube) => {
      tube
        .add(style.cylinder(0.029, height, 'bubble', { ...options, inside: true }), [x, bottom + height / 2, z], {})
        .post(0.031, 0.014, 'toyBlue', [x, bottom - 0.004, z]);
      for (let i = 0; i < count; i++) {
        const at: Position = [x, bottom + radius * (2 * i + 1) + 0.004, z];
        tube.part(`spare-${i + 1}`, at, (spare) => spare.ball(radius, 'toyOrange', at));
      }
      return tube;
    });
  }

  /** Small spare balloons on strings, tied to the wrist. Only in the first-person view. */
  bunch(): this {
    if (!this.options.held) return this;
    const { style, options } = this;
    return this.group(SPARES, (bunch) => {
      BUNCH.forEach((at, i) => {
        const [x, y, z] = at.map((value, axis) => value - KNOT[axis]!) as [number, number, number];
        const length = Math.hypot(x, y, z);
        const along: Position = [(Math.asin(z / length) * 180) / Math.PI, 0, (Math.atan2(-x, y) * 180) / Math.PI];
        const middle: Position = [KNOT[0] + x / 2, KNOT[1] + y / 2, KNOT[2] + z / 2];
        bunch.part(`bunch-${i + 1}`, KNOT, (one) =>
          one
            .add(style.cylinder(0.004, length, 'white', { ...options, outline: false }), middle, { turn: along })
            .ball(0.042, 'toyRed', at, [1, 1.08, 1]),
        );
      });
      return bunch;
    });
  }

  private add(part: pc.Entity, [x, y, z]: Position, placement: { scale?: Position; turn?: Position }): this {
    const [left, bottom, front] = this.origin;
    attach(this.root, part, [x - left, y - bottom, z - front], placement);
    return this;
  }
}

type Model = (builder: Builder) => Builder;

const MODELS: Record<string, Model> = {
  'water-gun': (b) =>
    b
      .box([0.09, 0.1, 0.32], 'toyGreen', [0, 0, 0.01])
      .box([0.1, 0.035, 0.24], 'toyYellow', [0, -0.03, 0])
      .tube(0.036, 0.06, 'toyYellow', [0, 0.01, -0.17])
      .tube(0.026, 0.17, 'toyGreen', [0, 0.01, -0.26])
      .tube(0.04, 0.035, 'toyOrange', [0, 0.01, -0.34])
      .tube(0.028, 0.035, 'toyOrange', [0, 0.01, -0.37])
      // The tank, with a screw cap.
      .tank('tank', { type: 'ball', radius: 0.085 }, 'water', [0, 0.115, 0.05], 0.12, [1, 0.95, 1.25])
      .part('cap', [0, 0.2, 0.05], (cap) => cap.post(0.032, 0.03, 'toyOrange', [0, 0.2, 0.05]))
      .box([0.06, 0.03, 0.03], 'toyOrange', [0, 0.065, 0.15])
      .grip('toyPurple', 'toyOrange'),
  'water-balloon': (b) =>
    // Grows out of the hand below it.
    b.part('balloon', [0, -0.09, -0.1], (balloon) =>
      balloon
        .ball(0.13, 'toyRed', [0, 0.03, -0.12], [1, 1, 1.12])
        .ball(0.032, 'white', [-0.055, 0.1, -0.19], [1, 0.7, 1.2])
        .ball(0.06, 'toyYellow', [0.075, 0.05, -0.2], [0.8, 0.8, 0.6])
        .ball(0.045, 'toyYellow', [-0.05, -0.035, -0.225], [0.8, 0.8, 0.6])
        .cone(0.035, 0.05, 'toyRed', [0, 0.03, 0.045], [-90, 0, 0])
        .tube(0.02, 0.02, 'toyRed', [0, 0.03, 0.072]),
    ).bunch(),
  slingshot: (b) => {
    b.post(0.027, 0.24, 'wood', [0, -0.16, -0.2])
      .post(0.032, 0.09, 'toyBlue', [0, -0.2, -0.2])
      .ball(0.036, 'wood', [0, -0.045, -0.2]);
    for (const side of [-1, 1]) {
      b.post(0.022, 0.18, 'wood', [side * 0.05, 0.02, -0.2], [0, 0, side * -32])
        .post(0.028, 0.03, 'toyBlue', [side * 0.09, 0.085, -0.2], [0, 0, side * -32])
        .band(side);
    }
    return b
      .spareBalls()
      .part('pouch', [0, 0.08, 0.005], (pouch) => pouch.box([0.07, 0.05, 0.015], 'toyPurple', [0, 0.08, 0.005]))
      .part('ball', [0, 0.08, -0.03], (ball) => ball.ball(0.045, 'toyOrange', [0, 0.08, -0.03]));
  },
  'paint-blaster': (b) =>
    b
      .box([0.11, 0.11, 0.29], 'toyOrange', [0, 0, 0.01])
      .box([0.12, 0.03, 0.18], 'white', [0, -0.015, 0.02])
      .tube(0.045, 0.19, 'white', [0, 0.01, -0.22])
      .tube(0.05, 0.025, 'toyOrange', [0, 0.01, -0.2])
      .tube(0.058, 0.04, 'toyPurple', [0, 0.01, -0.345])
      .tube(0.042, 0.025, 'toyYellow', [0, 0.01, -0.372])
      // Paint pots in a rack.
      .box([0.075, 0.02, 0.27], 'toyPurple', [0, 0.062, 0.0])
      .part('pot-1', [0, 0.11, 0.09], (pot) => pot.tank('pot-1', { type: 'ball', radius: 0.05 }, PAINT_POTS[0], [0, 0.11, 0.09], 0.15))
      .part('pot-2', [0, 0.11, 0], (pot) => pot.tank('pot-2', { type: 'ball', radius: 0.05 }, PAINT_POTS[1], [0, 0.11, 0], 0.15))
      .part('pot-3', [0, 0.11, -0.09], (pot) => pot.tank('pot-3', { type: 'ball', radius: 0.05 }, PAINT_POTS[2], [0, 0.11, -0.09], 0.15))
      .ball(0.02, 'toyRed', [0.058, 0.03, 0.09], [0.5, 1.3, 1])
      .ball(0.016, 'toyBlue', [-0.057, 0.02, -0.06], [0.5, 1.2, 1])
      .grip('toyBlue', 'toyYellow'),
  'bubble-gun': (b) =>
    b
      .ball(0.09, 'toyPurple', [0, 0, 0], [0.8, 0.9, 1.7])
      .ball(0.05, 'pink', [0, 0.02, 0.13], [1, 1, 0.8])
      .tube(0.024, 0.18, 'white', [0, 0.01, -0.22])
      // The ring that the bubbles come out of.
      .tube(0.088, 0.024, 'toyYellow', [0, 0.01, -0.34])
      .tube(0.066, 0.03, 'bubble', [0, 0.01, -0.34])
      .part('bottle', [0, 0.08, 0.03], (bottle) =>
        bottle
          .tank('bottle', { type: 'cylinder', radius: 0.045, height: 0.1 }, 'water', [0, 0.115, 0.03], 0.15)
          .post(0.05, 0.025, 'pink', [0, 0.17, 0.03])
          .ball(0.022, 'bubble', [0.012, 0.12, -0.01]),
      )
      .ball(0.03, 'white', [0.068, 0.02, 0.0], [0.4, 1, 1])
      .grip('toyYellow', 'pink'),
  'snowball-launcher': (b) =>
    b
      .box([0.11, 0.11, 0.26], 'toyBlue', [0, 0, 0.02])
      .box([0.12, 0.03, 0.18], 'white', [0, -0.01, 0.02])
      .tube(0.052, 0.22, 'white', [0, 0.01, -0.21])
      .tube(0.066, 0.045, 'toyBlue', [0, 0.01, -0.335])
      .tube(0.052, 0.03, 'toyRed', [0, 0.01, -0.37])
      // Snow in a hopper with a lid.
      .box([0.085, 0.025, 0.1], 'toyRed', [0, 0.063, 0.04])
      .tank('hopper', { type: 'cylinder', radius: 0.066, height: 0.1 }, 'white', [0, 0.125, 0.04], 0.1)
      .part('lid', [0, 0.183, 0.04], (lid) =>
        lid.post(0.072, 0.018, 'toyRed', [0, 0.183, 0.04]).ball(0.02, 'toyYellow', [0, 0.2, 0.04]),
      )
      .part('pump', [0, -0.05, -0.2], (pump) => pump.box([0.075, 0.05, 0.1], 'toyRed', [0, -0.05, -0.2]))
      .grip('toyRed', 'toyYellow'),
  'foam-dart-blaster': (b) =>
    b
      .box([0.08, 0.1, 0.3], 'toyYellow', [0, 0, 0.01])
      .box([0.09, 0.03, 0.2], 'toyBlue', [0, -0.02, 0])
      .tube(0.03, 0.2, 'toyBlue', [0, 0.01, -0.23])
      .tube(0.045, 0.05, 'toyOrange', [0, 0.01, -0.35])
      .tube(0.03, 0.02, 'white', [0, 0.01, -0.38])
      // Every tube holds two darts.
      .part('rack', [0, 0.06, -0.02], (rack) => {
        rack.box([0.06, 0.02, 0.24], 'toyRed', [0, 0.062, -0.02]);
        for (let i = 0; i < DART_TUBES; i++) {
          rack.tank(`tube-${i + 1}`, { type: 'cylinder', radius: 0.024, height: 0.075 }, 'toyBlue', [0, 0.11, 0.07 - i * 0.06], 0.05);
        }
        return rack;
      })
      .part('bolt', [0, 0.03, 0.16], (bolt) => bolt.box([0.1, 0.025, 0.03], 'toyRed', [0, 0.03, 0.16]))
      .grip('toyOrange', 'toyRed'),
  'confetti-cannon': (b) =>
    b
      .ball(0.085, 'toyPurple', [0, 0, 0.06], [1, 1, 1.2])
      .tube(0.055, 0.16, 'pink', [0, 0.01, -0.08])
      .tube(0.068, 0.045, 'toyYellow', [0, 0.01, -0.17])
      .tube(0.078, 0.14, 'toyPurple', [0, 0.01, -0.26])
      .tube(0.094, 0.035, 'toyYellow', [0, 0.01, -0.345])
      .tube(0.07, 0.03, 'pink', [0, 0.01, -0.355])
      // Paper for the next bursts.
      .tank('drum', { type: 'ball', radius: 0.06 }, 'pink', [0, 0.115, 0.03], 0.12)
      .part('crank', [0.095, 0, 0.06], (crank) =>
        crank
          .post(0.012, 0.05, 'white', [0.095, 0, 0.06], [0, 0, 90])
          .box([0.014, 0.07, 0.022], 'toyYellow', [0.12, 0.03, 0.06])
          .ball(0.018, 'toyOrange', [0.132, 0.062, 0.06]),
      )
      .grip('toyYellow', 'toyBlue'),
};

/** Where a hand holds each model. */
const GRIPS: Record<string, Position> = {
  'water-balloon': [0.01, -0.105, -0.09],
  slingshot: [0.005, -0.2, -0.2],
};
const PISTOL_GRIP: Position = [0.005, -0.14, 0.105];

export function gripOf(model: string): Position {
  return GRIPS[model] ?? PISTOL_GRIP;
}

/** `held` models are for the first-person view: they have finer edges and no shadow. */
export function createWeapon(style: VisualStyle, model: string, options: ShapeOptions = {}): pc.Entity {
  const build = MODELS[model];
  if (!build) throw new Error(`No model for weapon "${model}"`);
  const { root, tanks } = build(new Builder(model, style, options));
  TANKS.set(root, tanks);
  return root;
}
