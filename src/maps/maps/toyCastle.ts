import type { ColorName } from '../../style/VisualStyle';
import type { TargetPlacement } from '../../targets/TargetConfig';
import type { ZoneConfig } from '../../territory/Territory';
import type { Triple } from '../../utils/MathUtils';
import type { MapConfig, MapPiece, Pool, Trampoline } from '../MapConfig';
import { barriers, bothWays, box, corners, fence, groundWithPools, halves, plank, post, slab, spawnsFor, tree as roundTree } from '../pieces';

/**
 * A big map. Only the southern half is described here, with the castle of the
 * blue team; the northern one is the same, turned by 180 degrees.
 */

/** Distance from the centre to each fence. */
const HALF = 39;
const GROUND = 120;
/** Boards meet decks slightly below the top, so their outlines do not poke through. */
const LIP = 0.03;

const MOAT = { min: [-20, 14], max: [20, 17] } as const;
const SURFACE = -0.15;
const POOLS: readonly Pool[] = [
  { ...MOAT, surface: SURFACE },
  { min: [-20, -17], max: [20, -14], surface: SURFACE },
];
/** Just above the ground, so that bots can use the bridges. */
const BRIDGE_TOP = 0.08;
const BRIDGES = [-14, 0, 14];

/** Walls around a yard: outer edges, thickness, height, and half the width of the gates. */
const CASTLE = { x: 12, front: 22, back: 36, thick: 1.2, wall: 3, gate: 2, sideGate: 29 };
const CUSHION: Trampoline = { position: [7.4, 0.42, 25.2], radius: 1.2, height: 4 };

/** There are many trees here, so only the biggest ball of leaves is perfectly round. */
const tree = (x: number, z: number, scale = 1): MapPiece[] =>
  roundTree(x, z, scale).map((piece) => (piece.shape === 'sphere' && piece.radius < scale ? { ...piece, small: true } : piece));

function moat(): MapPiece[] {
  const [from, to] = [MOAT.min[1] - 0.7, MOAT.max[1] + 0.7];
  return [
    ...BRIDGES.flatMap((x) => [
      slab([x - 1.7, from], [x + 1.7, to], BRIDGE_TOP, 0.2, 'wood'),
      ...corners(x, (from + to) / 2, 1.6).map(([px, pz]) => post(px, pz, 1.1, 'toyRed')),
    ]),
    // Low ramps out of the water at both ends.
    plank([-17.6, -1, 15.5], [MOAT.min[0], 0, 15.5], { width: 2.4, thickness: 0.2, color: 'sand' }),
    plank([17.6, -1, 15.5], [MOAT.max[0], 0, 15.5], { width: 2.4, thickness: 0.2, color: 'sand' }),
  ];
}

/** Teeth on top of a wall, along x. */
function teeth(fromX: number, toX: number, z: number): MapPiece[] {
  const count = Math.floor((toX - fromX) / 1.7);
  return Array.from({ length: count + 1 }, (_, i) =>
    box([0.8, 0.7, 0.35], [fromX + ((toX - fromX) * i) / count, CASTLE.wall + 0.35, z], 'white', { grounded: true }),
  );
}

function castle(): MapPiece[] {
  const { x, front, back, thick, wall, gate, sideGate } = CASTLE;
  const stone = 'grey';
  const wide = x - gate;
  const lintel = 0.4;
  const sideWall = (fromZ: number, toZ: number, side: number): MapPiece =>
    box([thick, wall, toZ - fromZ], [side, wall / 2, (fromZ + toZ) / 2], stone, { grounded: true });
  return [
    // Front wall with a gate. People can walk along the top.
    ...[-1, 1].map((side) => box([wide, wall - lintel, thick], [side * (gate + wide / 2), (wall - lintel) / 2, front], stone, { grounded: true })),
    box([x * 2, lintel, thick], [0, wall - lintel / 2, front], 'toyBlue'),
    ...teeth(-9.2, 9.2, front - 0.42),
    // Sides with small gates, and the back.
    ...[-x, x].flatMap((side) => [sideWall(front + thick / 2, sideGate - 1.7, side), sideWall(sideGate + 1.7, back - thick / 2, side)]),
    box([x * 2 + thick, wall, thick], [0, wall / 2, back], stone, { grounded: true }),
    ...teeth(-11, 11, back - 0.42),
    // Towers.
    ...[-x, x].flatMap((side): MapPiece[] => [
      { shape: 'cylinder', color: stone, radius: 2, height: 5, position: [side, 2.5, front], grounded: true },
      { shape: 'cylinder', color: 'white', radius: 2.2, height: 0.5, position: [side, 5.1, front] },
      { shape: 'cone', color: 'toyBlue', radius: 2.6, height: 3, position: [side, 6.8, front] },
      { shape: 'cylinder', color: stone, radius: 1.5, height: 4, position: [side, 2, back], grounded: true },
      { shape: 'cone', color: 'toyBlue', radius: 2, height: 2.2, position: [side, 5.1, back] },
    ]),
    // The keep, against the back wall.
    box([5, 5.5, 2.6], [0, 2.75, 34.2], 'white', { grounded: true }),
    { shape: 'cone', color: 'toyBlue', radius: 3, height: 3, position: [0, 7, 34.2] },
    box([1.6, 2.2, 0.1], [0, 1.1, 32.88], 'wood', { solid: false }),
    ...[-1.4, 1.4].map((dx) => box([0.7, 1, 0.1], [dx, 3.8, 32.88], 'bubble', { solid: false })),
    post(0, 34.2, 10.5, 'wood'),
    box([1.7, 0.9, 0.06], [0.95, 9.9, 34.2], 'toyBlue', { solid: false }),
    // A ramp behind the front wall, and a cushion that bounces people onto it.
    plank([-3.2, 0, 23.6], [-8.4, wall - LIP, 23.6], { width: 1.8, thickness: 0.2, color: 'wood' }),
    box([2, wall, 1.9], [-9.4, wall / 2, 23.55], 'wood', { grounded: true }),
    { shape: 'cylinder', color: 'toyPurple', radius: 1.45, height: 0.38, position: [CUSHION.position[0], 0.19, CUSHION.position[2]], grounded: true },
    { shape: 'cylinder', color: 'pink', radius: CUSHION.radius, height: 0.04, position: [CUSHION.position[0], 0.4, CUSHION.position[2]], outline: false },
    // Hay in the yard.
    ...hay(-9.2, 33.4), ...hay(8.8, 33.6),
  ];
}

function hay(x: number, z: number): MapPiece[] {
  return [
    box([1.8, 0.9, 1.2], [x, 0.45, z], 'toyYellow', { grounded: true }),
    box([1.1, 0.8, 1.1], [x + 0.2, 1.3, z], 'toyYellow', { rotation: [0, 20, 0] }),
  ];
}

/** A closed house with a pointed roof along x. */
function house(x: number, z: number, wall: ColorName, roof: ColorName): MapPiece[] {
  const [width, depth, height] = [4.2, 3.6, 2.5];
  const eave = depth / 2 + 0.35;
  const ridge = height + 1.7;
  return [
    box([width, height, depth], [x, height / 2, z], wall, { grounded: true }),
    box([width - 0.1, 0.9, depth / 2], [x, height + 0.4, z], wall),
    ...[-1, 1].map((side) => plank([x, height - 0.15, z + side * eave], [x, ridge, z], { width: width + 0.6, thickness: 0.2, color: roof })),
    ...[-1, 1].flatMap((side) => [
      box([0.9, 1.7, 0.08], [x - side * 0.9, 0.87, z + side * 1.81], 'wood', { solid: false }),
      box([0.9, 0.8, 0.08], [x + side * 0.9, 1.5, z + side * 1.81], 'bubble', { solid: false }),
    ]),
    box([0.5, 1.4, 0.5], [x + 1.2, ridge - 0.1, z - 0.7], 'toyRed'),
  ];
}

/** A counter under a striped roof. */
function stall(x: number, z: number, color: ColorName): MapPiece[] {
  return [
    box([3, 1, 0.9], [x, 0.5, z], 'wood', { grounded: true }),
    ...[-1.4, 1.4].map((dx) => post(x + dx, z + 0.3, 2.5, 'white')),
    ...[-1.2, -0.6, 0, 0.6, 1.2].map((dx, i) => plank([x + dx, 2.2, z - 0.9], [x + dx, 2.7, z + 0.8], { width: 0.6, thickness: 0.1, color: i % 2 ? 'white' : color })),
    ...[-0.9, -0.3, 0.4, 1].map((dx, i): MapPiece => ({
      shape: 'sphere', color: i % 2 ? 'toyGreen' : 'toyRed', radius: 0.2, small: true, position: [x + dx, 1.18, z],
    })),
  ];
}

function well(x: number, z: number): MapPiece[] {
  return [
    { shape: 'cylinder', color: 'grey', radius: 1.1, height: 0.9, position: [x, 0.45, z], grounded: true },
    { shape: 'cylinder', color: 'water', radius: 0.85, height: 0.04, position: [x, 0.92, z], outline: false },
    ...[-0.95, 0.95].map((dx) => post(x + dx, z, 2.4, 'wood')),
    { shape: 'cone', color: 'toyRed', radius: 1.6, height: 1, position: [x, 2.8, z] },
  ];
}

const hedge = (x: number, z: number, along: 'x' | 'z', length: number): MapPiece =>
  box(along === 'x' ? [length, 1.5, 0.9] : [0.9, 1.5, length], [x, 0.75, z], 'toyGreen', { grounded: true });

function flowers(x: number, z: number): MapPiece[] {
  return (['toyRed', 'pink', 'white', 'toyYellow', 'toyPurple'] as const).map((color, i) => ({
    shape: 'sphere', color, radius: 0.2, small: true, solid: false,
    position: [x + Math.cos(i * 1.26) * 0.8, 0.22, z + Math.sin(i * 1.26) * 0.8],
  }));
}

/** The square in the middle, for both sides. */
function market(): MapPiece[] {
  return [
    ...well(5.6, 4.6),
    ...stall(-4.6, 6.4, 'toyRed'),
    ...stall(-8.6, 1.6, 'toyPurple'),
    ...stall(3.4, 9.6, 'toyOrange'),
    box([1.1, 1.1, 1.1], [9.4, 0.55, 1.4], 'toyYellow', { grounded: true }),
    box([0.8, 0.8, 0.8], [10.2, 0.4, 2.4], 'toyRed', { grounded: true }),
  ];
}

function village(): MapPiece[] {
  return [
    ...house(27.2, 6.2, 'white', 'toyRed'),
    ...house(25.2, 12.6, 'pink', 'toyPurple'),
    ...house(33.4, 12.6, 'toyYellow', 'toyBlue'),
    ...house(20, 24.6, 'mint', 'toyRed'),
    ...house(28.4, 20.6, 'pink', 'toyBlue'),
    ...house(33.6, 29, 'white', 'toyPurple'),
    ...house(23.4, 32.6, 'toyYellow', 'toyRed'),
    ...hay(14.4, 7.4), ...hay(30.4, 34.4), ...hay(17.6, 36.4), ...hay(37, 19),
    box([1.2, 1.2, 1.2], [16.6, 0.6, 31.6], 'wood', { grounded: true }),
    ...tree(36, 5.4), ...tree(28, 36, 1.1), ...tree(36.4, 35.6),
    ...tree(16.4, 20, 0.8),
  ];
}


function garden(): MapPiece[] {
  return [
    // Hedges around the area, open at the corners.
    hedge(-20, 12.2, 'x', 5), hedge(-20, 3.6, 'x', 5), hedge(-24.6, 8, 'z', 4.4), hedge(-15.2, 8, 'z', 4.4),
    hedge(-29, 11.6, 'z', 5), hedge(-31.6, 5, 'x', 5), hedge(-26, 17, 'x', 5), hedge(-33, 15.6, 'x', 4),
    ...flowers(-20, 13.6), ...flowers(-26.4, 6), ...flowers(-31, 3.4),
    // Orchard beside the castle.
    ...tree(-18, 21.6), ...tree(-25, 22.6, 1.1), ...tree(-32, 21), ...tree(-20.6, 28, 1.1), ...tree(-28.4, 28.4), ...tree(-35.6, 27, 1.1),
    ...tree(-17.8, 34), ...tree(-25.4, 34.6), ...tree(-33.4, 34.4), ...tree(-36, 10, 1.1), ...tree(-11, 11.2, 0.8),
    ...hay(-22.6, 25.4), ...hay(-31.4, 31.4), ...hay(-15.6, 26),
    box([1.2, 1.2, 1.2], [-29.6, 0.6, 24.4], 'wood', { grounded: true }),
  ];
}

/** Hills and trees behind the fence, for both sides. */
function scenery(): MapPiece[] {
  const hillAt = (x: number, z: number, radius: number): MapPiece => ({ shape: 'sphere', color: 'grass', radius, position: [x, -radius * 0.6, z] });
  return [
    hillAt(-75, 20, 28), hillAt(-60, 70, 34), hillAt(10, 85, 32), hillAt(68, 58, 30),
    ...([[-44, 18, 1.5], [-46, -4, 1.8], [-24, 45, 1.7], [4, 44, 1.5], [30, 46, 1.8], [45, 26, 1.6]] as const).flatMap(([x, z, scale]) => tree(x, z, scale)).map((piece) => ({ ...piece, small: true })),
  ].map((piece) => ({ ...piece, solid: false }));
}

const TARGET_PLACEMENTS: readonly TargetPlacement[] = [
  // On the square.
  { kind: 'balloon', color: 'toyPurple', position: [0, 2.6, 3], motion: { offset: [0, 1.2, 0], period: 4 } },
  { kind: 'duck', color: 'toyYellow', position: [-3, 0, -2.6], motion: { offset: [5, 0, 0], period: 7 } },
  { kind: 'balloon', color: 'toyBlue', position: [7, 1.8, -8.4] },
  // In both moats and on a bridge.
  { kind: 'duck', color: 'toyYellow', position: [3.4, SURFACE - 0.05, 15.5], motion: { offset: [6, 0, 0], period: 7 } },
  { kind: 'duck', color: 'toyOrange', position: [-3.4, SURFACE - 0.05, -15.5], motion: { offset: [-6, 0, 0], period: 7 } },
  { kind: 'balloon', color: 'toyYellow', position: [-14, 1.8, 15.5] },
  // On a wall and in the yards.
  { kind: 'duck', color: 'toyPurple', position: [4, CASTLE.wall, 22.25], yaw: 180 },
  { kind: 'balloon', color: 'toyRed', position: [-5.6, 1.8, 28], motion: { offset: [3, 0, 0], period: 6 } },
  { kind: 'balloon', color: 'toyGreen', position: [5.6, 1.8, -28], motion: { offset: [-3, 0, 0], period: 6 } },
  // Village and garden.
  { kind: 'balloon', color: 'toyOrange', position: [20, 1.8, 7], motion: { offset: [0, 1.4, 0], period: 4 } },
  { kind: 'duck', color: 'toyYellow', position: [26, 0, 27.4], motion: { offset: [-6, 0, 0], period: 7 } },
  { kind: 'duck', color: 'toyOrange', position: [31, 0, 16.4], yaw: -100 },
  { kind: 'balloon', color: 'toyBlue', position: [-20, 1.8, 8] },
  { kind: 'duck', color: 'toyYellow', position: [-28, 0, 20], motion: { offset: [0, 0, 5], period: 7 } },
  { kind: 'balloon', color: 'toyPurple', position: [-20, 1.8, -8] },
  { kind: 'duck', color: 'toyPurple', position: [-31, 0, -16.4], yaw: 60 },
  { kind: 'balloon', color: 'toyRed', position: [20, 1.8, -8], motion: { offset: [0, 1.4, 0], period: 4 } },
  { kind: 'duck', color: 'toyYellow', position: [28, 0, -20], motion: { offset: [0, 0, -5], period: 7 } },
];

/** The square, and two areas on either side of it for each team. */
const ZONES: readonly ZoneConfig[] = [
  { name: 'Village', centre: [19.6, 6.4], size: [6, 6] },
  { name: 'Garden', centre: [-20, 8], size: [6, 6] },
  { name: 'Market', centre: [0, 0], size: [6, 6] },
  { name: 'Orchard', centre: [-19.6, -6.4], size: [6, 6] },
  { name: 'Hedges', centre: [20, -8], size: [6, 6] },
];

const WAYPOINTS = bothWays([
  // From the castle to the square.
  [0, 25.6], [0, 19.4], [0, 15.5], [0, 12], [-1, 4], [-6, 26.4], [4.4, 26.6], [-6.6, 19.4], [6.6, 19.4], [7.4, 12.2], [-6.8, 10],
  [9.5, 29], [14.6, 29], [-9.5, 29], [-14.6, 29],
  // East: through the village.
  [14, 12], [14, 15.5], [14, 19], [12.6, 3.4], [16, 1], [24, 1.4], [31.6, 1.4], [31.6, 8.4], [21.8, 16.6], [28.6, 16.8], [35.6, 16],
  [24, 20], [24.4, 27.6], [17.2, 28.4], [32.6, 24], [29, 31.4], [18.4, 34], [35.6, 32.6],
  // West: through the garden and the orchard.
  [-14, 12.4], [-14, 15.5], [-14, 19], [-11.6, 6], [-16, 4], [-24.6, 11.6], [-22.6, 15], [-26.8, 3.6], [-32, 8], [-35.6, 13],
  [-29, 19.2], [-21.6, 20], [-34.6, 23.6], [-25.4, 28], [-21, 31.4], [-29, 34.6], [-16, 31.4],
]);

export const TOY_CASTLE: MapConfig = {
  id: 'toy-castle',
  name: 'Toy Castle',
  description: 'Big map with two castles behind moats, a market square, a village, hedges and an orchard.',
  spawns: spawnsFor([[-3.6, 30.6, 0], [3.6, 30.6, 0], [-6.8, 30, -10], [6.8, 30, 10]]),
  zones: ZONES,
  flags: { blue: [0, 0, 28.6], orange: [0, 0, -28.6] },
  duck: [0, 0, 0],
  pools: POOLS,
  trampolines: [CUSHION, { ...CUSHION, position: [-CUSHION.position[0], CUSHION.position[1], -CUSHION.position[2]] }],
  bounds: { min: [-44, -10, -44], max: [44, 30, 44] },
  lighting: { mood: 'evening', sunAngles: [50, -35, 0] },
  ambience: {
    loops: [
      { sound: 'breeze', volume: 0.35 },
      { sound: 'water', volume: 0.5, at: [0, 15.5], range: 16 },
      { sound: 'water', volume: 0.5, at: [0, -15.5], range: 16 },
    ],
    calls: [
      { sound: 'songbird', volume: 0.45, pause: [5, 13] },
      { sound: 'chime', volume: 0.4, pause: [18, 35] },
    ],
  },
  butterflies: [[-20, 14], [20, -14], [-26, 26], [26, -26]],
  pieces: [
    ...groundWithPools(GROUND, POOLS, 'grass', 'toyBlue'),
    { shape: 'cylinder', color: 'sand', radius: 11.5, height: 0.03, position: [0, 0.015, 0], grounded: true, outline: false },
    ...halves([...moat(), ...castle(), ...market(), ...village(), ...garden(), ...scenery()]),
    ...fence(HALF, ['white', 'toyRed'], 2.6),
  ],
  targets: TARGET_PLACEMENTS,
  waypoints: WAYPOINTS,
  meetingPoints: [[0, 0, 0], ...bothWays([[0, 12], [16, 1]])] satisfies Triple[],
  barriers: barriers(HALF),
};
