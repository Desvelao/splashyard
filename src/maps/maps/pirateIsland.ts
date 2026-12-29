import type { ColorName } from '../../style/VisualStyle';
import type { TargetPlacement } from '../../targets/TargetConfig';
import type { ZoneConfig } from '../../territory/Territory';
import type { Triple } from '../../utils/MathUtils';
import type { MapConfig, MapPiece, Pool, Trampoline } from '../MapConfig';
import { barriers, bothWays, box, corners, fence, groundWithPools, halves, palm, plank, post, slab, spawnsFor } from '../pieces';

/**
 * A big map. Only the southern half is described here, with the ship of the
 * blue team; the northern one is the same, turned by 180 degrees.
 */

/** Distance from the centre to each fence. */
const HALF = 39;
/** The beach goes on for a bit behind the fence, then the sea begins. */
const SHORE = 46;
const SEA = 200;
/** Boards meet decks slightly below the top, so their outlines do not poke through. */
const LIP = 0.03;

const HILL = { half: 5, passage: 1.8, top: 3 };
const LAGOON = { min: [9, 6], max: [28, 15] } as const;
const SURFACE = -0.15;
const POOLS: readonly Pool[] = [
  { ...LAGOON, surface: SURFACE },
  { min: [-28, -15], max: [-9, -6], surface: SURFACE },
];
/** Just above the ground, so that bots can use the bridges. */
const BRIDGE = { x: 17, top: 0.08 };
const SHIP = { z: 33, deck: 2, stern: 3 };
const DRUM: Trampoline = { position: [-8.6, 0.62, 32.4], radius: 1.35, height: 3.4 };

/** Rocks with a cave below that is open to all four sides, and a ramp up from each side. */
function hill(): MapPiece[] {
  const { half, passage, top } = HILL;
  const side = (half + passage) / 2;
  const block = half - passage;
  const roof = 0.4;
  return [
    ...corners(0, 0, side).map(([x, z]) => box([block, top - roof, block], [x, (top - roof) / 2, z], 'grey', { grounded: true })),
    box([half * 2, roof, half * 2], [0, top - roof / 2, 0], 'grass'),
    // The mast of an old ship, as a lookout.
    { shape: 'cylinder', color: 'wood', radius: 0.18, height: 5, position: [0, top + 2.5, 0], grounded: true },
    { shape: 'cylinder', color: 'toyRed', radius: 0.8, height: 0.5, position: [0, top + 3.6, 0] },
    box([1.8, 1.1, 0.06], [0.95, top + 4.4, 0], 'black', { solid: false }),
    { shape: 'sphere', color: 'white', radius: 0.26, position: [0.95, top + 4.45, 0], solid: false },
    ...halves([
      plank([11.5, 0, side], [half, top - LIP, side], { width: 2.4, thickness: 0.25, color: 'wood' }),
      plank([-side, 0, 11.5], [-side, top - LIP, half], { width: 2.4, thickness: 0.25, color: 'wood' }),
      { shape: 'sphere', color: 'grey', radius: 1.3, position: [half + 0.5, 0.3, half + 0.7] },
      { shape: 'sphere', color: 'grey', radius: 0.9, position: [half + 1.2, 0.2, -half + 0.4] },
      // Something to hide behind at the top.
      ...barrel(3.6, -1.2, top),
      ...barrel(2.7, -1.5, top),
      crate(-3.4, 0.6, 0.9, top),
    ]),
  ];
}

function barrel(x: number, z: number, y = 0, color: ColorName = 'wood'): MapPiece[] {
  return [
    { shape: 'cylinder', color, radius: 0.45, height: 1.1, position: [x, y + 0.55, z], grounded: true },
    ...[0.28, 0.82].map((height): MapPiece => ({
      shape: 'cylinder', color: 'black', radius: 0.48, height: 0.08, position: [x, y + height, z], solid: false, outline: false,
    })),
  ];
}

function crate(x: number, z: number, size: number, y = 0, color: ColorName = 'toyYellow'): MapPiece {
  return box([size, size, size], [x, y + size / 2, z], color, { grounded: true });
}

function lagoon(): MapPiece[] {
  const { x, top } = BRIDGE;
  const [from, to] = [LAGOON.min[1] - 0.7, LAGOON.max[1] + 0.7];
  const middle = (from + to) / 2;
  return [
    slab([x - 1.6, from], [x + 1.6, to], top, 0.2, 'wood'),
    ...[-1.55, 1.55].flatMap((side) => [
      ...[from + 0.3, middle, to - 0.3].map((z) => post(x + side, z, 1.1, 'wood')),
      box([0.1, 0.12, to - from - 0.6], [x + side, 0.95, middle], 'toyYellow'),
    ]),
    // Low ramps out of the water at both ends and beside the bridge.
    plank([11.6, -1, 10.5], [LAGOON.min[0], 0, 10.5], { width: 3, thickness: 0.2, color: 'sand' }),
    plank([25.4, -1, 10.5], [LAGOON.max[0], 0, 10.5], { width: 3, thickness: 0.2, color: 'sand' }),
    plank([21.5, -1, 8.6], [21.5, 0, LAGOON.min[1]], { width: 2.4, thickness: 0.2, color: 'sand' }),
    plank([13, -1, 12.4], [13, 0, LAGOON.max[1]], { width: 2.4, thickness: 0.2, color: 'sand' }),
    // A raft.
    slab([21.6, 11], [23.8, 13.2], 0.1, 0.25, 'wood'),
  ];
}

/** Lies on the beach. The deck is reached over the gangplank, the stern from a drum or with a jump. */
function ship(): MapPiece[] {
  const { z, deck, stern } = SHIP;
  const mast = 7.5;
  return [
    box([12, deck, 4], [0, deck / 2, z], 'wood', { grounded: true }),
    box([2.8, deck - 0.02, 2.8], [6, (deck - 0.02) / 2, z], 'wood', { rotation: [0, 45, 0], grounded: true }),
    box([12.1, 0.3, 4.1], [0, 1.2, z], 'toyBlue', { solid: false }),
    box([2.6, stern - deck, 4], [-4.7, (stern + deck) / 2, z], 'toyBlue', { grounded: true }),
    // Rails, open at the gangplank.
    box([5.6, 0.6, 0.15], [-0.6, deck + 0.3, z - 1.92], 'toyYellow', { grounded: true }),
    box([9.4, 0.6, 0.15], [1.3, deck + 0.3, z + 1.92], 'toyYellow', { grounded: true }),
    plank([3.7, 0, 26.2], [3.7, deck - LIP, z - 2], { width: 1.7, thickness: 0.18, color: 'toyYellow' }),
    // Bowsprit, mast and sails.
    { ...plank([7.6, deck + 0.1, z], [10, deck + 1.3, z], { width: 0.2, thickness: 0.2, color: 'wood' }), solid: false },
    { shape: 'cylinder', color: 'wood', radius: 0.2, height: mast, position: [0, deck + mast / 2, z], grounded: true },
    box([5, 2.6, 0.12], [0, deck + 4.2, z - 0.3], 'white', { solid: false }),
    box([5.02, 0.6, 0.14], [0, deck + 4.2, z - 0.3], 'toyBlue', { solid: false }),
    box([3.4, 1.3, 0.12], [0, deck + 6.4, z - 0.3], 'white', { solid: false }),
    box([1.3, 0.7, 0.06], [0.7, deck + mast + 0.1, z], 'toyBlue', { solid: false }),
    // Portholes.
    ...[-4, -1.6, 0.8].map((x): MapPiece => ({
      shape: 'sphere', color: 'bubble', radius: 0.3, position: [x, 0.7, z - 1.86], solid: false,
    })),
    crate(1.6, z + 1.1, 0.8, deck, 'toyRed'),
    { shape: 'cylinder', color: 'toyRed', radius: 1.6, height: 0.58, position: [DRUM.position[0], 0.29, DRUM.position[2]], grounded: true },
    { shape: 'cylinder', color: 'white', radius: DRUM.radius, height: 0.04, position: [DRUM.position[0], 0.6, DRUM.position[2]], outline: false },
  ];
}

/** A closed hut with a straw roof. */
function hut(x: number, z: number, color: ColorName): MapPiece[] {
  return [
    box([3.6, 2.4, 3.6], [x, 1.2, z], color, { grounded: true }),
    { shape: 'cone', color: 'sand', radius: 3.2, height: 1.9, position: [x, 3.3, z] },
    box([1.1, 1.7, 0.08], [x, 0.87, z - 1.81], 'wood', { solid: false }),
    box([0.08, 0.8, 0.9], [x - 1.81, 1.4, z], 'white', { solid: false }),
  ];
}

function rowingBoat(x: number, z: number, yaw: number): MapPiece[] {
  return [
    box([1.7, 0.9, 4], [x, 0.45, z], 'toyRed', { rotation: [0, yaw, 0], grounded: true }),
    box([1.4, 0.06, 3.6], [x, 0.92, z], 'wood', { rotation: [0, yaw, 0], outline: false }),
  ];
}

const boulder = (x: number, z: number, radius: number): MapPiece => ({ shape: 'sphere', color: 'grey', radius, position: [x, radius * 0.3, z] });

/** Things to hide behind, every few steps. */
function cover(): MapPiece[] {
  return [
    // A palisade in front of the ship.
    ...Array.from({ length: 9 }, (_, i): MapPiece => ({
      shape: 'cylinder', color: i % 2 ? 'wood' : 'toyYellow', radius: 0.36, height: 1.5 + (i % 3) * 0.15, position: [(i - 4) * 0.72, 0.75 + (i % 3) * 0.075, 19], grounded: true,
    })),
    // Village in the east.
    ...hut(19, 24, 'pink'),
    ...hut(28.5, 28, 'mint'),
    ...hut(18.5, 33.2, 'toyYellow'),
    ...barrel(11.4, 21.6), ...barrel(12.3, 22.1), ...barrel(11.7, 22.7, 0, 'toyRed'),
    ...barrel(23.6, 21.3), ...barrel(24.5, 21),
    crate(12.6, 30.5, 1.3), crate(13.7, 31.4, 1, 0, 'toyRed'),
    crate(32, 20, 1.4), crate(33.2, 20.8, 0.9, 0, 'toyRed'), crate(24, 33.8, 1.2),
    ...barrel(35, 30),
    boulder(33.5, 12, 1.3), boulder(7.6, 16.6, 1.1),
    ...palm(31.2, 8.6, 5, 0.4), ...palm(36, 25, 5.4, 1), ...palm(30, 17, 4.6, 2), ...palm(34.6, 35.4, 5, 0.2),
    // Beach in the east, level with the hill.
    ...barrel(26.5, 2.4), ...barrel(27.4, 2),
    crate(16.4, 2.6, 1.2),
    // Palm grove in the west.
    ...palm(-12, 8, 4.8, 0.3), ...palm(-20.3, 8.6, 5.2, 1), ...palm(-11.6, 15.6, 4.4, 0.6), ...palm(-20.6, 15.8, 5, 2),
    ...palm(-27.4, 12, 5.4, 0.9), ...palm(-26, 20.4, 4.6, 1.4), ...palm(-16.4, 23, 5.2, 0.1), ...palm(-33.4, 18.6, 5, 0.5), ...palm(-36, 6, 4.6, 0.8),
    boulder(-7.8, 12.4, 1), boulder(-24.2, 5, 1.4), boulder(-19.6, 20.2, 1.2), boulder(-31.4, 9.4, 1.1), boulder(-10.6, 26, 1.2), boulder(-14.8, 35.4, 1.5),
    // Treasure, and the boat that brought it.
    ...rowingBoat(-25.6, 27, 35),
    box([1.7, 0.9, 1.1], [-32, 0.45, 28.6], 'toyRed', { grounded: true }),
    box([1.7, 0.5, 1.1], [-32, 1.2, 29], 'toyRed', { rotation: [-40, 0, 0] }),
    ...[[-0.5, 0], [0, 0.12], [0.45, -0.1], [0.1, -0.3], [-0.3, 0.3]].map(([dx, dz]): MapPiece => ({
      shape: 'sphere', color: 'toyYellow', radius: 0.28, small: true, position: [-32 + dx!, 0.95, 28.5 + dz!],
    })),
    ...barrel(-20.6, 31.5), ...barrel(-21.5, 31.9), crate(-34.6, 34, 1.4),
  ];
}

/** Out at sea, for both sides. */
function scenery(): MapPiece[] {
  const islet = (x: number, z: number, radius: number): MapPiece[] => [
    { shape: 'sphere', color: 'sand', radius, position: [x, -radius * 0.75, z], solid: false },
    ...palm(x, z, 7, x),
  ];
  return [
    ...islet(-78, 20, 12), ...islet(-60, 82, 14), ...islet(40, 88, 11),
    ...palm(-42.5, 14, 6, 1), ...palm(-43, -8, 7, 2), ...palm(-18, 42.8, 6.5, 0.4), ...palm(25, 43, 7, 1.6), ...palm(42.6, 30, 6.5, 0.7),
  ].map((piece) => ({ ...piece, solid: false, small: piece.color !== 'sand', sharp: true }));
}

/** Four strips of water around the island. */
function sea(): MapPiece[] {
  const flat = { outline: false, sharp: true, solid: false } as const;
  return halves([
    slab([-SEA, SHORE], [SEA, SEA], -0.3, 0.1, 'water', flat),
    slab([SHORE, -SHORE], [SEA, SHORE], -0.3, 0.1, 'water', flat),
  ]);
}

const TARGET_PLACEMENTS: readonly TargetPlacement[] = [
  // Around the hill.
  { kind: 'balloon', color: 'toyPurple', position: [1.6, 4.6, 2.6] },
  { kind: 'balloon', color: 'toyRed', position: [0, 1.4, 6.6], motion: { offset: [0, 1.4, 0], period: 4 } },
  { kind: 'duck', color: 'toyYellow', position: [0, 0, -7.4], motion: { offset: [3, 0, 0], period: 5 } },
  { kind: 'duck', color: 'toyOrange', position: [7.4, 0, 0], yaw: 90 },
  // In both lagoons.
  { kind: 'duck', color: 'toyYellow', position: [11.5, SURFACE - 0.05, 8], motion: { offset: [3, 0, 0], period: 6 } },
  { kind: 'balloon', color: 'toyBlue', position: [22.7, 1.6, 12.1] },
  { kind: 'duck', color: 'toyPurple', position: [-17, BRIDGE.top, -10.5], yaw: 40 },
  { kind: 'balloon', color: 'toyYellow', position: [-23, 1.4, -8.5], motion: { offset: [3, 0, 0], period: 6 } },
  // Grove, village and beaches.
  { kind: 'balloon', color: 'toyOrange', position: [-16, 1.8, 11], motion: { offset: [0, 1.4, 0], period: 4 } },
  { kind: 'duck', color: 'toyYellow', position: [-29.6, 0, 24], motion: { offset: [0, 0, -5], period: 7 } },
  { kind: 'balloon', color: 'toyGreen', position: [24, 1.8, 25.5] },
  { kind: 'duck', color: 'toyYellow', position: [14, 0, 18.4], motion: { offset: [5, 0, 0], period: 7 } },
  { kind: 'balloon', color: 'toyRed', position: [30.5, 1.6, -2.5], motion: { offset: [0, 0, 5], period: 6 } },
  { kind: 'duck', color: 'toyOrange', position: [-22, 0, 1.5], yaw: 60 },
  { kind: 'balloon', color: 'toyPurple', position: [16, 1.8, -17], motion: { offset: [0, 1.2, 0], period: 4 } },
  { kind: 'duck', color: 'toyYellow', position: [24, 0, -23], motion: { offset: [6, 0, 0], period: 8 } },
  { kind: 'balloon', color: 'toyBlue', position: [-23.6, 1.6, -25] },
  { kind: 'duck', color: 'toyPurple', position: [-9, 0, -20.5], yaw: 20 },
];

/** The cave, and two areas on either side of it for each team. */
const ZONES: readonly ZoneConfig[] = [
  { name: 'Palms', centre: [-16, 12], size: [6, 6] },
  { name: 'Beach', centre: [21.5, 0], size: [6, 6] },
  { name: 'Cave', centre: [0, 0], size: [6, 6] },
  { name: 'Cove', centre: [-21.5, 0], size: [6, 6] },
  { name: 'Grove', centre: [16, -12], size: [6, 6] },
];

const WAYPOINTS = bothWays([
  // From the ship to the cave.
  [0, 23], [-5.2, 20], [5.2, 20], [0, 15.4], [0.6, 8.4], [8.4, 0.6], [5, 13.6],
  // East: over the bridge or around the lagoon.
  [10, 18.2], [17, 17.6], [17, 10.5], [17, 4.4], [24, 18], [30.6, 14.2], [30.4, 5], [31, 0], [13, 0], [35.4, 15],
  [14.6, 25.6], [23.6, 26.6], [33, 24], [23.4, 30.6], [32.6, 32], [28, 34.6], [14, 34.6], [11, 26],
  // West: through the grove or along the beach.
  [-10.4, 11], [-16, 6.4], [-15.8, 18], [-23.6, 14], [-28, 7.4], [-30.6, 14], [-22.4, 23], [-30, 23], [-35, 26],
  [-10.6, 22.4], [-17, 28], [-28, 32], [-22, 35], [-11.6, 31],
]);

export const PIRATE_ISLAND: MapConfig = {
  id: 'pirate-island',
  name: 'Pirate Island',
  description: 'Big island with two ships, a hill with a cave, lagoons with bridges, a palm grove and a village.',
  spawns: spawnsFor([[-2.4, 28.6, 0], [-6, 27.6, -8], [7.4, 27.6, 8], [10.4, 28.6, 12]]),
  zones: ZONES,
  flags: { blue: [0, 0, 26.6], orange: [0, 0, -26.6] },
  duck: [0, 0, 0],
  pools: POOLS,
  trampolines: [DRUM, { ...DRUM, position: [-DRUM.position[0], DRUM.position[1], -DRUM.position[2]] }],
  bounds: { min: [-44, -10, -44], max: [44, 30, 44] },
  lighting: { mood: 'noon', sunAngles: [48, 35, 0] },
  ambience: {
    loops: [
      { sound: 'breeze', volume: 0.4 },
      { sound: 'water', volume: 0.6, at: [18.5, 10.5], range: 18 },
      { sound: 'water', volume: 0.6, at: [-18.5, -10.5], range: 18 },
      { sound: 'water', volume: 0.5, at: [0, 44], range: 22 },
      { sound: 'water', volume: 0.5, at: [0, -44], range: 22 },
    ],
    calls: [{ sound: 'songbird', volume: 0.4, pause: [6, 15] }],
  },
  butterflies: [[-16, 12], [16, -12], [-28, 16], [28, -16]],
  pieces: [
    ...groundWithPools(SHORE, POOLS, 'sand', 'toyBlue'),
    ...sea(),
    ...hill(),
    ...halves([...lagoon(), ...ship(), ...cover(), ...scenery()]),
    ...fence(HALF, ['wood'], 3),
  ],
  targets: TARGET_PLACEMENTS,
  waypoints: WAYPOINTS,
  meetingPoints: [[0, 0, 0], ...bothWays([[0, 15.4], [17, 4.4]])] satisfies Triple[],
  barriers: barriers(HALF),
};
