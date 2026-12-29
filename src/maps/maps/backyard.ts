import type { ColorName } from '../../style/VisualStyle';
import type { TargetPlacement } from '../../targets/TargetConfig';
import type { ZoneConfig } from '../../territory/Territory';
import type { Triple } from '../../utils/MathUtils';
import type { MapConfig, MapPiece, Pool, Trampoline } from '../MapConfig';
import { barriers, box, corners, fence, plank, post, tree } from '../pieces';
import type { SpawnPoint } from '../spawns';

/** Distance from the centre to each fence. */
const HALF = 17;
/** The lawn reaches this far, well past the fence. */
const LAWN = 80;
const TREEHOUSE_DECK = 3;
/** Boards meet decks slightly below the top, so their outlines do not poke through. */
const LIP = 0.03;

const POOL: Pool = { min: [4, -3.5], max: [11, 3.5], surface: -0.15 };
const POOL_DEPTH = 1;

const TRAMPOLINE: Trampoline = { position: [-3.6, 0.52, -8], radius: 1.35, height: 3.4 };

/** The lawn is made of four slabs around the hole for the pool. */
function lawn(): MapPiece[] {
  const [x0, z0] = POOL.min;
  const [x1, z1] = POOL.max;
  const slab = (fromX: number, toX: number, fromZ: number, toZ: number): MapPiece =>
    box(
      [toX - fromX, POOL_DEPTH, toZ - fromZ],
      [(fromX + toX) / 2, -POOL_DEPTH / 2, (fromZ + toZ) / 2],
      'grass',
      { outline: false, sharp: true },
    );
  return [
    slab(-LAWN, x0, -LAWN, LAWN),
    slab(x1, LAWN, -LAWN, LAWN),
    slab(x0, x1, -LAWN, z0),
    slab(x0, x1, z1, LAWN),
  ];
}

function pool(): MapPiece[] {
  const [x0, z0] = POOL.min;
  const [x1, z1] = POOL.max;
  const [width, length] = [x1 - x0, z1 - z0];
  const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2];
  const rim = 0.45;
  const edge = (size: Triple, position: Triple): MapPiece => box(size, position, 'white', { grounded: true });
  return [
    box([width, 0.2, length], [x, -POOL_DEPTH - 0.1, z], 'toyBlue', { outline: false }),
    box([width, 0.04, length], [x, POOL.surface - 0.02, z], 'water', { outline: false, solid: 'shots' }),
    edge([width + rim * 2, 0.05, rim], [x, 0.025, z0 - rim / 2]),
    edge([width + rim * 2, 0.05, rim], [x, 0.025, z1 + rim / 2]),
    edge([rim, 0.05, length], [x0 - rim / 2, 0.025, z]),
    edge([rim, 0.05, length], [x1 + rim / 2, 0.025, z]),
    // Steps out of the water, low enough to walk up.
    ...[0.26, 0.52, 0.78].map((height, i) =>
      box([1.6, height, 0.45], [x0 + 1, -POOL_DEPTH + height / 2, z1 - 1.125 + i * 0.45], 'white', { outline: false }),
    ),
    // A floating mat to stand on.
    box([1.9, 0.25, 1.9], [8.6, -0.03, -0.6], 'toyYellow'),
  ];
}

/** Platform around a big tree, reached by a ramp or from the trampoline. */
function treehouse(): MapPiece[] {
  const [x, z] = [-9, -8];
  const top = TREEHOUSE_DECK;
  const leaves = (dx: number, y: number, dz: number, radius: number): MapPiece => ({
    shape: 'sphere',
    color: 'toyGreen',
    radius,
    position: [x + dx, y, z + dz],
  });
  return [
    { shape: 'cylinder', color: 'wood', radius: 0.75, height: 7, position: [x, 3.5, z], grounded: true },
    box([5, 0.25, 5], [x, top - 0.125, z], 'wood'),
    ...corners(x, z, 2.2).map(([px, pz]) => post(px, pz, top - 0.1, 'wood')),
    plank([x, 0, 3.2], [x, top - LIP, z + 2.4], { width: 1.7, thickness: 0.2, color: 'toyYellow' }),
    // Rails to hide behind; the south side and the trampoline side are open.
    box([5, 0.9, 0.12], [x, top + 0.45, z - 2.44], 'toyRed'),
    box([0.12, 0.9, 4.7], [x - 2.44, top + 0.45, z], 'toyRed'),
    box([1.6, 0.9, 0.12], [x - 1.7, top + 0.45, z + 2.44], 'toyRed'),
    box([1.6, 0.9, 0.12], [x + 1.7, top + 0.45, z + 2.44], 'toyRed'),
    leaves(0, 8.3, 0, 2.5),
    leaves(2, 7.6, -0.9, 1.7),
    leaves(-2, 7.7, 0.9, 1.8),
  ];
}

function trampoline(): MapPiece[] {
  const [x, y, z] = TRAMPOLINE.position;
  return [
    { shape: 'cylinder', color: 'toyBlue', radius: 1.6, height: 0.5, position: [x, 0.25, z], grounded: true },
    { shape: 'cylinder', color: 'black', radius: TRAMPOLINE.radius, height: 0.04, position: [x, y - 0.02, z], outline: false },
  ];
}

/** Table with benches and a parasol. */
function furniture(): MapPiece[] {
  const [x, z] = [-9.5, 10];
  return [
    box([2.6, 0.12, 1.3], [x, 0.8, z], 'wood'),
    box([0.4, 0.74, 0.4], [x, 0.37, z], 'wood', { grounded: true }),
    ...[-1.25, 1.25].map((side) => box([2.6, 0.45, 0.45], [x, 0.225, z + side], 'toyBlue', { grounded: true })),
    { shape: 'cylinder', color: 'white', radius: 0.05, height: 2.1, position: [x, 1.85, z] },
    { shape: 'cone', color: 'toyRed', radius: 1.8, height: 0.7, position: [x, 3.1, z] },
  ];
}

/** Garden shed with a door to the south and a window to the west. */
function shed(): MapPiece[] {
  const [x, z] = [12, -11];
  const wall = (size: Triple, dx: number, y: number, dz: number, color: ColorName = 'toyPurple'): MapPiece =>
    box(size, [x + dx, y, z + dz], color, { grounded: y === size[1] / 2 });
  const roof = { width: 4.8, thickness: 0.16, color: 'toyRed' } as const;
  return [
    wall([4, 2.4, 0.2], 0, 1.2, -1.9),
    wall([0.2, 2.4, 3.6], 1.9, 1.2, 0),
    wall([0.2, 1, 3.6], -1.9, 0.5, 0),
    wall([0.2, 0.5, 3.6], -1.9, 2.15, 0),
    wall([1.2, 2.4, 0.2], -1.4, 1.2, 1.9),
    wall([1.2, 2.4, 0.2], 1.4, 1.2, 1.9),
    wall([1.6, 0.35, 0.2], 0, 2.225, 1.9),
    plank([x, 2.4, z + 2.4], [x, 3.5, z], roof),
    plank([x, 2.4, z - 2.4], [x, 3.5, z], roof),
  ];
}

/** Hedges to hide behind. */
function hedges(): MapPiece[] {
  const hedge = (width: number, length: number, x: number, z: number): MapPiece =>
    box([width, 1.3, length], [x, 0.65, z], 'toyGreen', { grounded: true });
  return [
    hedge(5, 0.8, 0.5, 6.6),
    hedge(0.8, 5, -14, 3),
    hedge(0.8, 4, 14.2, 9.4),
    hedge(4.8, 0.8, 12.2, 11.8),
    hedge(0.8, 3.6, 2.6, -10),
    hedge(4, 0.8, -2.5, -3.2),
  ];
}

/** Flowers along the fence, and a house behind it. */
function decoration(): MapPiece[] {
  const colors: ColorName[] = ['toyRed', 'toyYellow', 'toyPurple', 'white'];
  const flowers = Array.from({ length: 14 }, (_, i): MapPiece[] => {
    const x = -15.5 + i * 2.4;
    return [
      { shape: 'cylinder', color: 'toyGreen', radius: 0.03, height: 0.5, position: [x, 0.25, 16.3], solid: false, outline: false },
      { shape: 'sphere', color: colors[i % colors.length]!, radius: 0.14, position: [x, 0.55, 16.3], solid: false },
    ];
  }).flat();
  const house = -25;
  const roof = { width: 19, thickness: 0.4, color: 'toyRed' } as const;
  return [
    ...flowers,
    box([17, 6, 7], [1, 3, house], 'sand', { grounded: true }),
    plank([1, 5.8, house + 4.3], [1, 9, house], roof),
    plank([1, 5.8, house - 4.3], [1, 9, house], roof),
    box([1.6, 2.8, 0.2], [1, 1.4, house + 3.55], 'toyBlue', { grounded: true }),
    ...[-5, 7].map((x) => box([2.4, 1.6, 0.2], [x, 3.2, house + 3.55], 'water')),
  ];
}

const TARGET_PLACEMENTS: readonly TargetPlacement[] = [
  // Above the trampoline, in the treehouse, over the pool, and around the garden.
  { kind: 'balloon', color: 'toyPurple', position: [-3.6, 4.6, -8] },
  { kind: 'balloon', color: 'toyBlue', position: [-10.4, TREEHOUSE_DECK + 1.5, -9.4] },
  { kind: 'balloon', color: 'toyRed', position: [6, 1.8, -2], motion: { offset: [4, 0, 4], period: 6 } },
  { kind: 'balloon', color: 'toyYellow', position: [12.6, 1.5, -11.8] },
  { kind: 'balloon', color: 'toyOrange', position: [-15.5, 2, 9], motion: { offset: [0, 1.5, 0], period: 4 } },
  { kind: 'balloon', color: 'toyRed', position: [15.5, 2.2, 3] },
  // Swimming in the pool, on the table, behind the hedges, and on the grass.
  { kind: 'duck', color: 'toyYellow', position: [5, -0.2, 1.8], motion: { offset: [5, 0, 0], period: 9 } },
  { kind: 'duck', color: 'toyPurple', position: [-8.7, 0.86, 10], yaw: 60 },
  { kind: 'duck', color: 'toyYellow', position: [-2.5, 0, -4.4], yaw: 20 },
  { kind: 'duck', color: 'toyOrange', position: [12, 0, 10.4], yaw: -60 },
  { kind: 'duck', color: 'toyYellow', position: [0, 0, 11.5], motion: { offset: [6, 0, 0], period: 7 } },
  { kind: 'duck', color: 'toyYellow', position: [5, 0, -14.5], motion: { offset: [-6, 0, 0], period: 8 } },
];

const SPAWNS: readonly SpawnPoint[] = [
  { position: [1, 0.05, 14.5], yaw: 0, team: 'blue' },
  { position: [-13, 0.05, 14.5], yaw: -25, team: 'blue' },
  { position: [8, 0.05, 14.5], yaw: 15, team: 'blue' },
  { position: [-5.5, 0.05, 14.8], yaw: -10, team: 'blue' },
  { position: [0, 0.05, -14], yaw: 180, team: 'orange' },
  { position: [-14, 0.05, -14.5], yaw: 205, team: 'orange' },
  { position: [7, 0.05, -14.5], yaw: 170, team: 'orange' },
  { position: [15.4, 0.05, -14.8], yaw: 160, team: 'orange' },
];

/** Two areas near each base and one between them. */
const ZONES: readonly ZoneConfig[] = [
  { name: 'Patio', centre: [-4.5, 10.5], size: [5, 5] },
  { name: 'Poolside', centre: [8, 7.3], size: [5, 5] },
  { name: 'Lawn', centre: [-2, 1.5], size: [5, 5] },
  { name: 'Shed', centre: [7, -8.5], size: [5, 5] },
  { name: 'Treehouse', centre: [-9, -13.4], size: [5, 5] },
];

const WAYPOINTS: readonly Triple[] = [
  [0.5, 0, 9], [-12.8, 0, 6.8], [-12, 0, -1], [-13.8, 0, -6], [-4.8, 0, -12.5], [-0.3, 0, -10.5], [-5.6, 0, -2],
  [1.6, 0, -5.6], [7, 0, -5.4], [12.8, 0, -5.8], [13.8, 0, 0], [13, 0, 5.5], [2.2, 0, 0], [3.2, 0, 4.9],
  [-5.6, 0, 5], [15.4, 0, -9], [12, 0, -10.6], [12, 0, -7.4], [4.4, 0, 13], [15.4, 0, 14.5],
];

export const BACKYARD: MapConfig = {
  id: 'backyard',
  name: 'Backyard',
  description: 'Small garden with a pool, treehouse, trampoline and hedges.',
  spawns: SPAWNS,
  zones: ZONES,
  flags: { blue: [-2.3, 0, 15.2], orange: [3.5, 0, -15] },
  duck: [0, 0, 0.3],
  pools: [POOL],
  trampolines: [TRAMPOLINE],
  bounds: { min: [-22, -10, -22], max: [22, 30, 22] },
  lighting: { mood: 'evening', sunAngles: [50, -30, 0] },
  ambience: {
    loops: [
      { sound: 'breeze', volume: 0.35 },
      { sound: 'water', volume: 0.8, at: [7.5, 0], range: 15 },
      { sound: 'crickets', volume: 0.5 },
    ],
    calls: [
      { sound: 'songbird', volume: 0.45, pause: [6, 15] },
      { sound: 'chime', volume: 0.8, pause: [9, 22] },
    ],
  },
  butterflies: [[-6, 13], [4, 13], [-12, 1], [13, 7], [0, -12]],
  pieces: [
    ...lawn(),
    ...pool(),
    ...treehouse(),
    ...trampoline(),
    ...furniture(),
    ...shed(),
    ...hedges(),
    ...fence(HALF),
    ...decoration(),
    ...tree(-24, 4, 1.7),
    ...tree(24, -6, 2),
    ...tree(22, 20, 1.6),
    ...tree(-21, 23, 1.8),
    ...tree(-17, -26, 1.9),
  ],
  targets: TARGET_PLACEMENTS,
  waypoints: WAYPOINTS,
  barriers: barriers(HALF),
};
