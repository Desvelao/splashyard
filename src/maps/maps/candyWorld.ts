import type { ColorName } from '../../style/VisualStyle';
import type { TargetPlacement } from '../../targets/TargetConfig';
import type { ZoneConfig } from '../../territory/Territory';
import type { Triple } from '../../utils/MathUtils';
import type { MapConfig, MapPiece, Pool, Trampoline } from '../MapConfig';
import { barriers, box, fence, plank, twice } from '../pieces';
import type { SpawnPoint } from '../spawns';

/**
 * Everything that matters for a match is there twice, turned by 180 degrees
 * around the centre, so that both teams have the same way to everything.
 */

/** Distance from the centre to each fence. */
const HALF = 19;
/** The ground reaches this far, well past the fence. */
const GROUND = 80;
/** Boards meet decks slightly below the top, so their outlines do not poke through. */
const LIP = 0.03;

const DEPTH = 1;
const SURFACE = -0.15;
/** The river: along the south in the west, along the north in the east, and across in the middle. */
const BEND = 3.5;
const END = 15;
const FAR = 4.5;
const NEAR = 0.5;
const RIVER: readonly Pool[] = [
  { min: [-END, NEAR], max: [-BEND, FAR], surface: SURFACE },
  { min: [-BEND, -FAR], max: [BEND, FAR], surface: SURFACE },
  { min: [BEND, -FAR], max: [END, -NEAR], surface: SURFACE },
];
/** Just above the ground, so that bots can use the bridges. */
const BRIDGE_TOP = 0.08;
const SIDE_BRIDGE = 9;

const CAKE = { x: 10, z: 10.5, layers: [[3.4, 1.3], [2.3, 2.6]] } as const;
const CAKE_TOP = CAKE.layers[1][1];
const HOUSE = { x: -10, z: -10.5 };

const MARSHMALLOWS: readonly Trampoline[] = [
  { position: [10, 0.62, 5.3], radius: 1.35, height: 3.4 },
  { position: [-10, 0.62, -5.3], radius: 1.35, height: 3.4 },
];

/** Slabs around the hole for the river. */
function ground(): MapPiece[] {
  const slab = (fromX: number, toX: number, fromZ: number, toZ: number): MapPiece =>
    box(
      [toX - fromX, DEPTH, toZ - fromZ],
      [(fromX + toX) / 2, -DEPTH / 2, (fromZ + toZ) / 2],
      'mint',
      { outline: false, sharp: true },
    );
  return [
    slab(-GROUND, -END, -GROUND, GROUND),
    slab(END, GROUND, -GROUND, GROUND),
    ...RIVER.flatMap(({ min, max }) => [slab(min[0], max[0], -GROUND, min[1]), slab(min[0], max[0], max[1], GROUND)]),
  ];
}

function river(): MapPiece[] {
  const rim = 0.4;
  /** Icing along a bank, on the dry side. */
  const icing = (fromX: number, toX: number, fromZ: number, toZ: number): MapPiece =>
    box([toX - fromX, 0.05, toZ - fromZ], [(fromX + toX) / 2, 0.025, (fromZ + toZ) / 2], 'white', { grounded: true });
  /** Out of the river, low enough to walk up. */
  const steps = (x: number, bank: number, towards: number): MapPiece[] =>
    [0.26, 0.52, 0.78].map((height, i) =>
      box([1.6, height, 0.45], [x, -DEPTH + height / 2, bank - towards * (1.125 - i * 0.45)], 'pink', { outline: false }),
    );
  return [
    ...RIVER.flatMap(({ min, max }) => {
      const [width, length] = [max[0] - min[0], max[1] - min[1]];
      const [x, z] = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2];
      return [
        box([width, 0.2, length], [x, -DEPTH - 0.1, z], 'chocolate', { outline: false, sharp: true }),
        box([width, 0.04, length], [x, SURFACE - 0.02, z], 'chocolate', { outline: false, sharp: true, solid: 'shots' }),
      ];
    }),
    icing(-END - rim, BEND + rim, FAR, FAR + rim),
    icing(-BEND - rim, END + rim, -FAR - rim, -FAR),
    icing(-END - rim, -BEND - rim, NEAR - rim, NEAR),
    icing(BEND + rim, END + rim, -NEAR, -NEAR + rim),
    icing(-END - rim, -END, NEAR, FAR),
    icing(END, END + rim, -FAR, -NEAR),
    icing(-BEND - rim, -BEND, -FAR, NEAR),
    icing(BEND, BEND + rim, -NEAR, FAR),
    // One way out of every part between two bridges.
    ...steps(-13, FAR, 1),
    ...steps(-5.5, NEAR, -1),
    ...steps(5.5, -NEAR, 1),
    ...steps(13, -FAR, -1),
  ];
}

/** Biscuits across the river, with candy canes at the ends. */
function bridges(): MapPiece[] {
  const thickness = 0.2;
  const deck = (x: number, z: number, width: number, length: number): MapPiece =>
    box([width, thickness, length], [x, BRIDGE_TOP - thickness / 2, z], 'wood');
  const middle = (NEAR + FAR) / 2;
  return [
    deck(0, 0, 5, FAR * 2 + 1),
    ...twice(-SIDE_BRIDGE, middle, (x, z) => [deck(x, z, 3, FAR - NEAR + 1)]),
    ...twice(-3.1, FAR + 0.9, (x, z) => [...cane(x, z, 2.2, 1), ...cane(-x, z, 2.2, -1)]),
    ...twice(-SIDE_BRIDGE, middle, (x, z) =>
      [-1, 1].flatMap((side) => [cane(x - 1.75, z + side * 2.7, 1.5, 1), cane(x + 1.75, z + side * 2.7, 1.5, -1)].flat()),
    ),
  ];
}

/** A striped stick with a hook, which points along x. */
function cane(x: number, z: number, height: number, towards: 1 | -1): MapPiece[] {
  const stripe = height / Math.round(height / 0.4);
  const color = (i: number): ColorName => (i % 2 === 0 ? 'toyRed' : 'white');
  const straight = Array.from({ length: Math.round(height / stripe) }, (_, i): MapPiece => ({
    shape: 'cylinder', color: color(i), radius: 0.11, height: stripe, position: [x, stripe * (i + 0.5), z], grounded: i === 0,
  }));
  const bend = 0.32;
  const arcs = 5;
  const hook = Array.from({ length: arcs }, (_, i): MapPiece => {
    const angle = ((i + 0.5) / arcs) * Math.PI;
    return {
      shape: 'cylinder',
      color: color(i + straight.length),
      radius: 0.11,
      height: (Math.PI * bend) / arcs + 0.05,
      position: [x + towards * bend * (1 - Math.cos(angle)), height + bend * Math.sin(angle), z],
      rotation: [0, 0, (-towards * angle * 180) / Math.PI],
      solid: false,
    };
  });
  return [...straight, ...hook];
}

/** A round lollipop as big as a tree. */
function lollipop(x: number, z: number, height: number, color: ColorName, yaw = 0): MapPiece[] {
  const radius = height * 0.32;
  const ring = (share: number, thickness: number, ringColor: ColorName): MapPiece => ({
    shape: 'cylinder', color: ringColor, radius: radius * share, height: thickness, position: [x, height, z], rotation: [90, yaw, 0],
  });
  return [
    { shape: 'cylinder', color: 'white', radius: 0.1, height, position: [x, height / 2, z], grounded: true },
    ring(1, 0.3, color),
    ring(0.7, 0.36, 'white'),
    ring(0.4, 0.42, color),
  ];
}

/** Two layers with icing and candles, and a wafer as a ramp. */
function cake(): MapPiece[] {
  const { x, z, layers: [[lower, step], [upper, top]] } = CAKE;
  const layer = (radius: number, from: number, to: number, color: ColorName): MapPiece => ({
    shape: 'cylinder', color, radius, height: to - from, position: [x, (from + to) / 2, z], grounded: from === 0,
  });
  const cream = (radius: number, y: number, count: number): MapPiece[] =>
    Array.from({ length: count }, (_, i): MapPiece => {
      const angle = ((i + 0.5) / count) * Math.PI * 2;
      return {
        shape: 'sphere', color: 'white', radius: 0.24, solid: false,
        position: [x + Math.cos(angle) * radius, y, z + Math.sin(angle) * radius],
      };
    });
  const candle = (dx: number, dz: number, color: ColorName): MapPiece[] => [
    { shape: 'cylinder', color, radius: 0.13, height: 1.1, position: [x + dx, top + 0.55, z + dz], grounded: true },
    { shape: 'cone', color: 'toyOrange', radius: 0.12, height: 0.35, position: [x + dx, top + 1.3, z + dz], solid: false },
  ];
  return [
    layer(lower, 0, step, 'pink'),
    layer(upper, step, top, 'chocolate'),
    ...cream(lower - 0.05, step - 0.05, 16),
    ...cream(upper - 0.05, top - 0.1, 12),
    ...candle(1.4, 0, 'toyYellow'),
    ...candle(-0.5, 1.4, 'toyBlue'),
    ...candle(-0.5, -1.4, 'toyGreen'),
    plank([1, 0, z], [x - upper + 0.15, top - LIP, z], { width: 1.8, thickness: 0.2, color: 'sand' }),
  ];
}

/** A house to walk through, with windows on both sides. The roof can be reached from the marshmallow. */
function gingerbreadHouse(): MapPiece[] {
  const { x, z } = HOUSE;
  const [width, length] = [5, 4.4];
  const [halfX, halfZ] = [width / 2 - 0.1, length / 2 - 0.1];
  const door = 1.8;
  const beside = (width - door) / 2;
  const wall = (size: Triple, dx: number, y: number, dz: number): MapPiece =>
    box(size, [x + dx, y, z + dz], 'wood', { grounded: y === size[1] / 2 });
  const roof = { width: width + 0.8, thickness: 0.18, color: 'chocolate' } as const;
  const eave = halfZ + 0.6;
  const buttons: ColorName[] = ['toyRed', 'toyYellow', 'toyBlue', 'toyPurple', 'toyGreen'];
  return [
    ...[-1, 1].flatMap((side) => [
      wall([0.2, 1, length - 0.4], side * halfX, 0.5, 0),
      wall([0.2, 0.5, length - 0.4], side * halfX, 2.15, 0),
      wall([beside, 2.4, 0.2], -(door + beside) / 2, 1.2, side * halfZ),
      wall([beside, 2.4, 0.2], (door + beside) / 2, 1.2, side * halfZ),
      wall([door, 0.35, 0.2], 0, 2.225, side * halfZ),
      plank([x, 2.4, z + side * eave], [x, 3.8, z], roof),
      // Icing along the edge of the roof.
      box([width + 0.9, 0.16, 0.16], [x, 2.36, z + side * (eave + 0.04)], 'white', { solid: false }),
      ...[-1.7, 1.7].map((dx, i): MapPiece => ({
        shape: 'sphere', color: buttons[(i + side + 1) % buttons.length]!, radius: 0.18, solid: false,
        position: [x + dx, 1.5, z + side * (halfZ + 0.12)],
      })),
    ]),
    ...buttons.map((color, i): MapPiece => ({ shape: 'sphere', color, radius: 0.26, position: [x - 2.2 + i * 1.1, 3.9, z], solid: false })),
  ];
}

function marshmallows(): MapPiece[] {
  return MARSHMALLOWS.flatMap(({ position: [x, top, z], radius }): MapPiece[] => [
    { shape: 'cylinder', color: 'white', radius: 1.6, height: top - 0.04, position: [x, (top - 0.04) / 2, z], grounded: true },
    { shape: 'cylinder', color: 'pink', radius, height: 0.04, position: [x, top - 0.02, z], outline: false },
  ]);
}

/** Things to hide behind. */
function cover(): MapPiece[] {
  const gumdrop = (radius: number, color: ColorName) => (x: number, z: number): MapPiece[] => [
    { shape: 'sphere', color, radius, position: [x, radius * 0.35, z] },
  ];
  /** A bar of chocolate that stands on its edge, half unwrapped. */
  const bar = (width: number, length: number) => (x: number, z: number): MapPiece[] => {
    const alongX = width > length;
    const size = (share: number, extra: number): Triple =>
      alongX ? [width * share, 1.3 + extra, length + extra] : [width + extra, 1.3 + extra, length * share];
    const paper: Triple = alongX ? [x - width / 4, 0.66, z] : [x, 0.66, z - length / 4];
    return [
      box(size(1, 0), [x, 0.65, z], 'chocolate', { grounded: true }),
      box(size(0.5, 0.06), paper, 'toyPurple', { grounded: true }),
    ];
  };
  return [
    ...twice(-3, 8.2, bar(4, 0.7)),
    ...twice(-14.3, 10.5, bar(0.7, 4)),
    ...twice(-4.4, 12.4, gumdrop(0.95, 'toyGreen')),
    ...twice(-13, 6.4, gumdrop(1, 'toyPurple')),
    ...twice(13.6, 4.2, gumdrop(0.9, 'toyOrange')),
    ...twice(-5.4, 6.2, (x, z) => [box([1.1, 1.1, 1.1], [x, 0.55, z], 'toyRed', { grounded: true, rotation: [0, 15, 0] })]),
    ...twice(-7.2, 14.5, (x, z) => lollipop(x, z, 3.6, 'toyBlue', 20)),
    ...twice(-16.8, 14, (x, z) => lollipop(x, z, 4.2, 'pink', -30)),
    ...twice(4.8, 13.6, (x, z) => lollipop(x, z, 3.4, 'toyYellow', 10)),
    ...twice(17.3, 6.5, (x, z) => lollipop(x, z, 4, 'toyRed', 70)),
    ...twice(-5.5, -1.5, (x, z) => lollipop(x, z, 3.2, 'toyPurple', 0)),
  ];
}

/** Behind the fence: more lollipops, ice cream and cupcakes. */
function scenery(): MapPiece[] {
  const iceCream = (x: number, z: number, radius: number, color: ColorName): MapPiece[] => [
    { shape: 'sphere', color, radius, position: [x, radius * 0.2, z] },
    { shape: 'sphere', color: 'toyRed', radius: radius * 0.14, position: [x, radius * 1.28, z] },
  ];
  const cupcake = (x: number, z: number, size: number, color: ColorName): MapPiece[] => [
    { shape: 'cylinder', color: 'chocolate', radius: size, height: size * 1.2, position: [x, size * 0.6, z], grounded: true },
    { shape: 'sphere', color, radius: size * 1.15, position: [x, size * 1.5, z] },
    { shape: 'sphere', color: 'white', radius: size * 0.7, position: [x, size * 2.4, z] },
    { shape: 'sphere', color: 'toyRed', radius: size * 0.25, position: [x, size * 3.15, z] },
  ];
  return [
    ...iceCream(-30, -34, 9, 'pink'),
    ...iceCream(-14, -42, 11, 'white'),
    ...iceCream(34, 30, 10, 'chocolate'),
    ...iceCream(38, -22, 8, 'white'),
    ...iceCream(-36, 26, 9, 'white'),
    ...cupcake(9, -27, 2.4, 'pink'),
    ...cupcake(-26, 4, 2.2, 'toyYellow'),
    ...cupcake(4, 28, 2.4, 'toyBlue'),
    ...lollipop(-23, -14, 7, 'toyOrange', 40),
    ...lollipop(24, -8, 7.5, 'toyPurple', -60),
    ...lollipop(25, 13, 6.5, 'toyGreen', -100),
    ...lollipop(-12, 25, 7, 'toyRed', 10),
    ...lollipop(20, -24, 6.5, 'toyBlue', 20),
  ];
}

const TARGET_PLACEMENTS: readonly TargetPlacement[] = [
  // On the cake, above a marshmallow, in the house, along the river, and around.
  { kind: 'balloon', color: 'toyPurple', position: [CAKE.x, CAKE_TOP + 1.5, CAKE.z] },
  { kind: 'balloon', color: 'toyBlue', position: [-10, 4.6, -5.3] },
  { kind: 'balloon', color: 'toyRed', position: [HOUSE.x, 1.5, HOUSE.z] },
  { kind: 'balloon', color: 'toyYellow', position: [-13.5, 1.4, 2.5], motion: { offset: [8, 0, 0], period: 7 } },
  { kind: 'balloon', color: 'toyOrange', position: [-12.5, 2, 15.5], motion: { offset: [0, 1.5, 0], period: 4 } },
  { kind: 'balloon', color: 'toyRed', position: [9.5, 1.8, -13.5] },
  // Swimming, on a bar of chocolate, on the lower layer of the cake, on the bridge, and on the ground.
  { kind: 'duck', color: 'toyYellow', position: [11.5, SURFACE - 0.05, -2.5], motion: { offset: [2.8, 0, 0], period: 6 } },
  { kind: 'duck', color: 'toyPurple', position: [-2.2, 1.3, 8.2], yaw: 20 },
  { kind: 'duck', color: 'toyOrange', position: [CAKE.x, CAKE.layers[0][1], CAKE.z + 2.85] },
  { kind: 'duck', color: 'toyYellow', position: [-1.6, BRIDGE_TOP, 0], motion: { offset: [3.2, 0, 0], period: 6 } },
  { kind: 'duck', color: 'toyYellow', position: [6, 0, 7], yaw: -40 },
  { kind: 'duck', color: 'toyYellow', position: [-4, 0, -15.2], motion: { offset: [8, 0, 0], period: 8 } },
];

const SOUTH_SPAWNS: ReadonlyArray<readonly [x: number, z: number, yaw: number]> = [
  [0, 15.8, 0], [-10, 16.2, -15], [-4, 16.5, -5], [6, 16, 10],
];
const SPAWNS: readonly SpawnPoint[] = [
  ...SOUTH_SPAWNS.map(([x, z, yaw]): SpawnPoint => ({ position: [x, 0.05, z], yaw, team: 'blue' })),
  ...SOUTH_SPAWNS.map(([x, z, yaw]): SpawnPoint => ({ position: [-x, 0.05, -z], yaw: yaw + 180, team: 'orange' })),
];

/** Two areas near each base and one between them. */
const ZONES: readonly ZoneConfig[] = [
  { name: 'Lollies', centre: [-9, 10], size: [5, 5] },
  { name: 'Cake', centre: [6.1, 6.9], size: [5, 5] },
  { name: 'Bridge', centre: [0, 0], size: [5, 5] },
  { name: 'House', centre: [-6.1, -6.9], size: [5, 5] },
  { name: 'Drops', centre: [9, -10], size: [5, 5] },
];

const WAYPOINTS: readonly Triple[] = [
  [0, 6.3], [-9, 6.3], [-9, -1.2], [-17, 2.5], [-16.8, 10], [-11.8, 13.4], [-2, 10.4], [3.2, 7.6],
  [11, 16], [16, 13.5], [15.8, 8], [16.8, 2], [6.5, 1.8], [12, 1.6],
].flatMap(([x, z]): Triple[] => [[x!, 0, z!], [-x!, 0, -z!]]);

export const CANDY_WORLD: MapConfig = {
  id: 'candy-world',
  name: 'Candy World',
  description: 'Chocolate river with bridges, a cake to climb, a gingerbread house and bouncy marshmallows.',
  spawns: SPAWNS,
  zones: ZONES,
  flags: { blue: [3, 0, 16.6], orange: [-3, 0, -16.6] },
  duck: [0, 0, 0],
  pools: RIVER,
  trampolines: MARSHMALLOWS,
  bounds: { min: [-24, -10, -24], max: [24, 30, 24] },
  lighting: { mood: 'noon', sunAngles: [48, -35, 0] },
  ambience: {
    loops: [
      { sound: 'breeze', volume: 0.35 },
      { sound: 'water', volume: 0.6, at: [-9, 2.5], range: 14 },
      { sound: 'water', volume: 0.6, at: [9, -2.5], range: 14 },
    ],
    calls: [
      { sound: 'chime', volume: 0.9, pause: [6, 14] },
      { sound: 'songbird', volume: 0.35, pause: [9, 20] },
    ],
  },
  butterflies: [[-9, 12], [9, -12], [-14, -8], [14, 14]],
  pieces: [
    ...ground(),
    ...river(),
    ...bridges(),
    ...cake(),
    ...gingerbreadHouse(),
    ...marshmallows(),
    ...cover(),
    ...fence(HALF, ['white', 'pink']),
    ...scenery(),
  ],
  targets: TARGET_PLACEMENTS,
  waypoints: WAYPOINTS,
  barriers: barriers(HALF),
};
