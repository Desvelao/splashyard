import type { ColorName } from '../../style/VisualStyle';
import type { TargetPlacement } from '../../targets/TargetConfig';
import type { ZoneConfig } from '../../territory/Territory';
import type { Triple } from '../../utils/MathUtils';
import type { MapConfig, MapPiece } from '../MapConfig';
import { barriers, box, plank, twice } from '../pieces';
import type { SpawnPoint } from '../spawns';

/** Like Candy World, the same for both teams: everything is there twice, turned by 180 degrees around the centre. */

/** Distance from the centre to each wall. */
const HALF = 19;
/** Low enough for the camera of the menu, which flies around outside. There is no ceiling, like in a doll's house. */
const WALL = 4.5;
/** Boards meet blocks slightly below the top, so their outlines do not poke through. */
const LIP = 0.03;

const COLORS: readonly ColorName[] = ['toyRed', 'toyYellow', 'toyBlue', 'toyGreen', 'toyPurple', 'toyOrange', 'pink', 'mint'];
const color = (i: number): ColorName => COLORS[i % COLORS.length]!;

const SHELF = { depth: 1.2, boards: [0.15, 1.25, 2.35, 3.4] } as const;
const SHELF_TOP = SHELF.boards[3];
const BLOCKS = { x: 14, z: 8.6, top: 3 };
const DESK = { x: -4.5, z: 12.3, height: 1 };
const TRAIN_Z = 4.9;
const WAGON_TOP = 1.05;

function room(): MapPiece[] {
  const thickness = 0.4;
  const middle = HALF + thickness / 2;
  /** A wall along x or z, with a stripe and round signs. */
  const wall = (alongX: boolean, side: number, paint: ColorName): MapPiece[] => {
    const place = (along: number, y: number, inwards: number): Triple =>
      alongX ? [along, y, side * (middle - inwards)] : [side * (middle - inwards), y, along];
    const size = (length: number, height: number, depth: number): Triple =>
      alongX ? [length, height, depth] : [depth, height, length];
    const length = HALF * 2 + (alongX ? thickness * 2 : 0);
    return [
      box(size(length, WALL, thickness), place(0, WALL / 2, 0), paint, { grounded: true }),
      box(size(length, 0.25, thickness + 0.16), place(0, WALL, 0), 'white'),
      box(size(HALF * 2 - 0.2, 0.35, 0.08), place(0, 0.175, 0.23), 'white', { solid: false, grounded: true }),
      ...[-12, -4, 4, 12].flatMap((along, i): MapPiece[] => {
        const rotation: Triple = alongX ? [90, 0, 0] : [0, 0, 90];
        const disc = (radius: number, height: number, shade: ColorName): MapPiece => ({
          shape: 'cylinder', color: shade, radius, height, position: place(along, 3.2, 0.2), rotation, solid: false,
        });
        return [disc(0.8, 0.12, 'white'), disc(0.6, 0.18, color(i + side + 1)), disc(0.25, 0.24, 'white')];
      }),
    ];
  };
  return [
    box([160, 1, 160], [0, -0.5, 0], 'sand', { outline: false }),
    // Carpets: in the middle, and from each checkout inwards.
    { shape: 'cylinder', color: 'mint', radius: 3.7, height: 0.03, position: [0, 0.015, 0], outline: false },
    ...twice(0, 14.5, (x, z) => [box([14, 0.03, 7], [x, 0.015, z], z > 0 ? 'toyBlue' : 'toyOrange', { outline: false, sharp: true })]),
    ...wall(true, 1, 'mint'),
    ...wall(true, -1, 'mint'),
    ...wall(false, 1, 'pink'),
    ...wall(false, -1, 'pink'),
  ];
}

/** Toys standing on a board. */
function toy(kind: number, x: number, y: number, z: number, shade: ColorName): MapPiece[] {
  return toyParts(kind, x, y, z, shade).map((piece) => ({ ...piece, small: true }));
}

function toyParts(kind: number, x: number, y: number, z: number, shade: ColorName): MapPiece[] {
  switch (kind % 5) {
    case 0:
      return [{ shape: 'sphere', color: shade, radius: 0.32, position: [x, y + 0.32, z] }];
    case 1:
      return [
        box([0.42, 0.6, 0.7], [x, y + 0.3, z], shade, { grounded: true }),
        box([0.46, 0.2, 0.4], [x, y + 0.34, z], 'white', { solid: false }),
      ];
    case 2:
      // Rings on a stick, the biggest at the bottom.
      return [0, 1, 2].map((i): MapPiece => ({
        shape: 'cylinder', color: color(kind + i), radius: 0.32 - i * 0.07, height: 0.2, position: [x, y + 0.1 + i * 0.2, z], grounded: i === 0,
      }));
    case 3:
      // A teddy.
      return [
        { shape: 'sphere', color: 'wood', radius: 0.25, position: [x, y + 0.23, z] },
        { shape: 'sphere', color: 'wood', radius: 0.19, position: [x, y + 0.57, z] },
        ...[-0.14, 0.14].map((dz): MapPiece => ({ shape: 'sphere', color: 'wood', radius: 0.07, position: [x, y + 0.74, z + dz], solid: false })),
      ];
    default:
      return [
        box([0.4, 0.4, 0.4], [x, y + 0.2, z - 0.05], shade, { grounded: true }),
        box([0.3, 0.3, 0.3], [x, y + 0.55, z - 0.05], color(kind + 3), { rotation: [0, 25, 0] }),
      ];
  }
}

/** A shelf along z with toys on both sides. */
function shelf(x: number, z: number, length: number, seed: number): MapPiece[] {
  const { depth, boards } = SHELF;
  const paint = color(seed);
  const count = Math.floor((length - 0.4) / 1.1);
  const gap = (length - 0.3) / count;
  return [
    box([0.12, SHELF_TOP - 0.1, length - 0.1], [x, (SHELF_TOP - 0.1) / 2, z], 'white', { outline: false }),
    ...[-1, 1].map((side) => box([depth, SHELF_TOP, 0.15], [x, SHELF_TOP / 2, z + side * (length / 2 - 0.075)], paint, { grounded: true })),
    ...boards.map((y) => box([depth - 0.06, 0.12, length - 0.1], [x, y - 0.06, z], paint)),
    ...boards.slice(0, 3).flatMap((y, level) =>
      [-1, 1].flatMap((side) =>
        Array.from({ length: count }, (_, i) => {
          const kind = seed * 3 + level * 2 + i + (side > 0 ? 3 : 0);
          return toy(kind, x + side * 0.31, y, z - length / 2 + 0.15 + gap * (i + 0.5), color(kind + level));
        }).flat(),
      ),
    ),
  ];
}

/** Three rows with two aisles. The middle row has a gap. */
const shelves = (): MapPiece[] => [
  ...twice(-14.5, 5.5, (x, z) => shelf(x, z, 7, z > 0 ? 0 : 1)),
  ...twice(-10.5, 3.3, (x, z) => shelf(x, z, 2.6, z > 0 ? 1 : 2)),
  ...twice(-10.5, 7.7, (x, z) => shelf(x, z, 2.6, z > 0 ? 2 : 3)),
  ...twice(-6.5, 5.5, (x, z) => shelf(x, z, 7, z > 0 ? 3 : 4)),
];

/** An engine with two wagons on straight rails. It stands still. */
function train(x: number, z: number): MapPiece[] {
  const ahead = Math.sign(x);
  const paint: ColorName = z > 0 ? 'toyRed' : 'toyBlue';
  const at = (along: number, y: number, side = 0): Triple => [x + ahead * along, y, z + side];
  const wheels = (along: number, radius: number): MapPiece[] =>
    [-0.62, 0.62].map((side) => ({ shape: 'cylinder', color: 'black', radius, height: 0.14, position: at(along, radius + 0.06, side), rotation: [90, 0, 0] }));
  const wagon = (along: number, shade: ColorName): MapPiece[] => [
    box([1.9, 0.7, 1.15], at(along, WAGON_TOP - 0.35), shade),
    ...wheels(along - 0.55, 0.26),
    ...wheels(along + 0.55, 0.26),
    box([0.5, 0.12, 0.2], at(along + 1.15, 0.5), 'grey'),
  ];
  return [
    ...[-0.5, 0.5].map((side) => box([13, 0.06, 0.1], at(0.4, 0.05, side), 'grey', { solid: false })),
    ...Array.from({ length: 11 }, (_, i) => box([0.3, 0.04, 1.6], at(-5.6 + i * 1.2, 0.02), 'chocolate', { solid: false, outline: false })),
    ...wagon(-2.3, 'toyYellow'),
    ...wagon(0.1, 'toyGreen'),
    box([2.4, 0.3, 1.1], at(2.5, 0.55), 'black'),
    box([0.95, 1.5, 1.2], at(1.85, 1.4), paint),
    box([1.2, 0.14, 1.4], at(1.85, 2.2), 'toyYellow'),
    box([0.5, 0.5, 1.24], at(1.85, 1.6), 'bubble', { solid: false }),
    { shape: 'cylinder', color: paint, radius: 0.46, height: 1.4, position: at(3, 1.12), rotation: [0, 0, 90] },
    { shape: 'cylinder', color: 'toyYellow', radius: 0.4, height: 0.16, position: at(3.74, 1.12), rotation: [0, 0, 90] },
    { shape: 'cylinder', color: 'black', radius: 0.14, height: 0.6, position: at(3.3, 1.8) },
    { shape: 'cylinder', color: 'toyYellow', radius: 0.22, height: 0.14, position: at(3.3, 2.1) },
    ...wheels(1.9, 0.38),
    ...wheels(3.2, 0.3),
  ];
}

/** Big blocks as jumping steps, and a ramp for everyone else. */
function blockTower(x: number, z: number): MapPiece[] {
  const { top } = BLOCKS;
  const side = Math.sign(z);
  /** A block with a round button on two sides. */
  const block = (dx: number, size: number, paint: ColorName): MapPiece[] => [
    box([size, size, size], [x - side * dx, size / 2, z], paint, { grounded: true }),
    { shape: 'cylinder', color: 'white', radius: size * 0.3, height: size + 0.06, position: [x - side * dx, size / 2, z], rotation: [90, 0, 0], solid: false },
  ];
  return [
    ...block(0, top, 'toyBlue'),
    ...block(2.5, 2, 'toyYellow'),
    ...block(4, 1, 'toyRed'),
    plank([x, 0, z + side * 6.6], [x, top - LIP, z + side * 1.45], { width: 1.8, thickness: 0.2, color: 'toyGreen' }),
  ];
}

/** A desk with a belt and a till. */
function checkout(x: number, z: number): MapPiece[] {
  const { height } = DESK;
  const side = Math.sign(z);
  return [
    box([4, height - 0.1, 1], [x, (height - 0.1) / 2, z], 'toyPurple', { grounded: true }),
    box([4.2, 0.1, 1.2], [x, height - 0.05, z], 'white'),
    box([2.2, 0.03, 0.7], [x - side * 0.7, height + 0.015, z], 'black', { outline: false }),
    box([0.8, 0.4, 0.6], [x + side * 1.3, height + 0.2, z], 'toyRed', { grounded: true }),
    box([0.7, 0.45, 0.12], [x + side * 1.3, height + 0.6, z - side * 0.1], 'grey', { rotation: [side * 20, 0, 0] }),
  ];
}

/** Things to hide behind, and toys too big for any shelf. */
function cover(): MapPiece[] {
  const crate = (size: number, paint: ColorName, turn: number) => (x: number, z: number): MapPiece[] => [
    box([size, size, size], [x, size / 2, z], paint, { grounded: true, rotation: [0, turn, 0] }),
  ];
  /** Sits in a corner and looks into the room. */
  const teddy = (x: number, z: number): MapPiece[] => {
    const [inX, inZ] = [-Math.sign(x) * 0.707, -Math.sign(z) * 0.707];
    const ball = (radius: number, y: number, ahead: number, aside: number, paint: ColorName): MapPiece => ({
      shape: 'sphere', color: paint, radius, position: [x + inX * ahead - inZ * aside, y, z + inZ * ahead + inX * aside],
    });
    return [
      ball(1, 0.95, 0, 0, 'wood'),
      ball(0.7, 1.02, 0.42, 0, 'sand'),
      ball(0.72, 2.3, 0.05, 0, 'wood'),
      ball(0.3, 2.2, 0.62, 0, 'sand'),
      ball(0.1, 2.32, 0.9, 0, 'black'),
      ...[-1, 1].flatMap((side) => [
        ball(0.27, 2.9, 0, side * 0.52, 'wood'),
        ball(0.09, 2.5, 0.68, side * 0.27, 'black'),
        ball(0.36, 1.2, 0.5, side * 0.9, 'wood'),
        ball(0.42, 0.4, 0.95, side * 0.6, 'wood'),
      ]),
    ];
  };
  const rocket = (x: number, z: number): MapPiece[] => [
    { shape: 'cylinder', color: 'white', radius: 0.6, height: 2.4, position: [x, 1.6, z] },
    { shape: 'cone', color: 'toyRed', radius: 0.62, height: 1.2, position: [x, 3.4, z] },
    { shape: 'cylinder', color: 'toyBlue', radius: 0.3, height: 1.3, position: [x, 2.1, z], rotation: [90, 0, 0], solid: false },
    ...[0, 90].map((turn) => box([2, 0.9, 0.14], [x, 0.45, z], 'toyRed', { grounded: true, rotation: [0, turn + 45, 0] })),
  ];
  return [
    ...twice(-2.8, 6.2, (x, z): MapPiece[] => [
      { shape: 'sphere', color: z > 0 ? 'toyOrange' : 'toyGreen', radius: 0.95, position: [x, 0.93, z] },
    ]),
    ...twice(3, 9.4, crate(1.2, 'toyPurple', 15)),
    ...twice(11.6, 2.2, crate(1.4, 'toyOrange', -20)),
    ...twice(11.3, 0.7, crate(0.9, 'mint', 30)),
    ...twice(-16.9, 16.7, teddy),
    ...twice(17.2, 17, rocket),
  ];
}

const TARGET_PLACEMENTS: readonly TargetPlacement[] = [
  // On the blocks, in the aisles, in the middle, and around.
  { kind: 'balloon', color: 'toyPurple', position: [BLOCKS.x, BLOCKS.top + 1.4, BLOCKS.z] },
  { kind: 'balloon', color: 'toyRed', position: [-8.5, 1.6, 3], motion: { offset: [0, 0, 5], period: 6 } },
  { kind: 'balloon', color: 'toyBlue', position: [12.5, 1.8, -5.5] },
  { kind: 'balloon', color: 'toyYellow', position: [-3, 2.2, 0], motion: { offset: [6, 0, 0], period: 6 } },
  { kind: 'balloon', color: 'toyOrange', position: [0, 1.8, -12], motion: { offset: [0, 1.5, 0], period: 4 } },
  { kind: 'balloon', color: 'toyGreen', position: [17, 1.8, -5.5] },
  // On the desk, on a block, in a wagon, on a shelf, and on the ground.
  { kind: 'duck', color: 'toyYellow', position: [DESK.x - 1, DESK.height + 0.03, DESK.z] },
  { kind: 'duck', color: 'toyPurple', position: [-11.5, 2, -BLOCKS.z], yaw: 40 },
  { kind: 'duck', color: 'toyOrange', position: [2, WAGON_TOP, TRAIN_Z], yaw: 180 },
  { kind: 'duck', color: 'toyYellow', position: [6.5, SHELF_TOP, -7.5], motion: { offset: [0, 0, 4], period: 6 } },
  { kind: 'duck', color: 'toyYellow', position: [8.5, 0, -8], motion: { offset: [0, 0, 5], period: 7 } },
  { kind: 'duck', color: 'toyYellow', position: [-9, 0, -13], yaw: 60 },
];

const SOUTH_SPAWNS: ReadonlyArray<readonly [x: number, z: number, yaw: number]> = [
  [0, 16.5, 0], [-9, 16.5, -10], [5, 16.8, 5], [-4.5, 17, 0],
];
const SPAWNS: readonly SpawnPoint[] = [
  ...SOUTH_SPAWNS.map(([x, z, yaw]): SpawnPoint => ({ position: [x, 0.05, z], yaw, team: 'blue' })),
  ...SOUTH_SPAWNS.map(([x, z, yaw]): SpawnPoint => ({ position: [-x, 0.05, -z], yaw: yaw + 180, team: 'orange' })),
];

/** Two areas near each base and one between them. The aisles are long and narrow. */
const ZONES: readonly ZoneConfig[] = [
  { name: 'Teddies', centre: [-12.5, 5.5], size: [3, 8] },
  { name: 'Blocks', centre: [9.5, 13], size: [5, 5] },
  { name: 'Train', centre: [0, 0], size: [5, 5] },
  { name: 'Bricks', centre: [-9.5, -13], size: [5, 5] },
  { name: 'Games', centre: [12.5, -5.5], size: [3, 8] },
];

const WAYPOINTS: readonly Triple[] = [
  [-1, 3], [-4.8, 1.5], [-4.8, 9.7], [-0.6, 9], [-8.5, 0.6], [-8.5, 5.5], [-8.5, 10.4], [-12.5, 0.8], [-12.5, 5.5], [-12.5, 10.4],
  [-17, 0.5], [-17, 10.5], [-10, 14.5], [-0.8, 14.8], [4.2, 12], [6, 7.2], [9.3, 11.6], [9.5, 15.8], [17.1, 13], [17.1, 6], [8.8, 4.2], [14.6, 4],
].flatMap(([x, z]): Triple[] => [[x!, 0, z!], [-x!, 0, -z!]]);

export const TOY_STORE: MapConfig = {
  id: 'toy-store',
  name: 'Toy Store',
  description: 'Giant shelves, a toy train, towers of blocks to climb and two checkouts.',
  spawns: SPAWNS,
  zones: ZONES,
  flags: { blue: [1.6, 0, 14.4], orange: [-1.6, 0, -14.4] },
  duck: [0, 0.03, 0],
  bounds: { min: [-24, -10, -24], max: [24, 30, 24] },
  lighting: { mood: 'indoor', sunAngles: [28, 35, 0] },
  ambience: {
    loops: [{ sound: 'shop', volume: 0.5 }],
    calls: [
      { sound: 'till', volume: 0.5, pause: [9, 22] },
      { sound: 'windUp', volume: 0.5, pause: [7, 18] },
      { sound: 'chime', volume: 0.5, pause: [12, 26] },
    ],
  },
  pieces: [
    ...room(),
    ...shelves(),
    ...twice(4, TRAIN_Z, train),
    ...twice(BLOCKS.x, BLOCKS.z, blockTower),
    ...twice(DESK.x, DESK.z, checkout),
    ...cover(),
  ],
  targets: TARGET_PLACEMENTS,
  waypoints: WAYPOINTS,
  barriers: barriers(HALF),
};
