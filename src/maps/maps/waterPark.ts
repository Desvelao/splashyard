import type { ColorName } from '../../style/VisualStyle';
import type { TargetPlacement } from '../../targets/TargetConfig';
import type { ZoneConfig } from '../../territory/Territory';
import type { Triple } from '../../utils/MathUtils';
import type { MapConfig, MapPiece, Pool } from '../MapConfig';
import { barriers, box, corners, fence, palm, plank, post, twice } from '../pieces';
import type { SpawnPoint } from '../spawns';

/** Like Candy World, the same for both teams: everything is there twice, turned by 180 degrees around the centre. */

/** Distance from the centre to each fence. */
const HALF = 19;
/** The ground reaches this far, well past the fence. */
const GROUND = 80;
/** Boards meet decks slightly below the top, so their outlines do not poke through. */
const LIP = 0.03;

const DEPTH = 1;
const SURFACE = -0.15;
const INNER = 3.5;
const OUTER = 14;
const SIDE = 4;
const CHANNEL = 1.5;
/** A pool in the west, one in the east, and a channel that joins them. */
const POOLS: readonly Pool[] = [
  { min: [-OUTER, -SIDE], max: [-INNER, SIDE], surface: SURFACE },
  { min: [-INNER, -CHANNEL], max: [INNER, CHANNEL], surface: SURFACE },
  { min: [INNER, -SIDE], max: [OUTER, SIDE], surface: SURFACE },
];
/** Just above the ground, so that bots can use the bridge. */
const BRIDGE_TOP = 0.08;

const TOWER = { x: -9, z: 11.5, deck: 3 };
const SPLASH = { x: 10.5, z: 11, radius: 4, top: 0.05 };
const MAT = { x: -8, z: -0.8, top: 0.095 };
const BAR = { x: -2.6, z: 8.4, height: 1.1 };

/** Slabs around the hole for the pools. */
function ground(): MapPiece[] {
  const slab = (fromX: number, toX: number, fromZ: number, toZ: number): MapPiece =>
    box(
      [toX - fromX, DEPTH, toZ - fromZ],
      [(fromX + toX) / 2, -DEPTH / 2, (fromZ + toZ) / 2],
      'sand',
      { outline: false, sharp: true },
    );
  return [
    slab(-GROUND, -OUTER, -GROUND, GROUND),
    slab(OUTER, GROUND, -GROUND, GROUND),
    ...POOLS.flatMap(({ min, max }) => [slab(min[0], max[0], -GROUND, min[1]), slab(min[0], max[0], max[1], GROUND)]),
  ];
}

function pools(): MapPiece[] {
  const rim = 0.45;
  /** Tiles along an edge, on the dry side. */
  const edge = (fromX: number, toX: number, fromZ: number, toZ: number): MapPiece =>
    box([toX - fromX, 0.05, toZ - fromZ], [(fromX + toX) / 2, 0.025, (fromZ + toZ) / 2], 'white', { grounded: true });
  /** Out of the water, low enough to walk up. */
  const steps = (x: number, bank: number, towards: number): MapPiece[] =>
    [0.26, 0.52, 0.78].map((height, i) =>
      box([1.6, height, 0.45], [x, -DEPTH + height / 2, bank - towards * (1.125 - i * 0.45)], 'white', { outline: false }),
    );
  return [
    ...POOLS.flatMap(({ min, max }) => {
      const [width, length] = [max[0] - min[0], max[1] - min[1]];
      const [x, z] = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2];
      return [
        box([width, 0.2, length], [x, -DEPTH - 0.1, z], 'toyBlue', { outline: false, sharp: true }),
        box([width, 0.04, length], [x, SURFACE - 0.02, z], 'water', { outline: false, sharp: true, solid: 'shots' }),
      ];
    }),
    ...twice(1, 1, (s) => {
      const span = (from: number, to: number): [number, number] => (s > 0 ? [from, to] : [-to, -from]);
      return [
        edge(-OUTER - rim, -INNER + rim, ...span(SIDE, SIDE + rim)),
        edge(INNER - rim, OUTER + rim, ...span(SIDE, SIDE + rim)),
        edge(-INNER + rim, INNER - rim, ...span(CHANNEL, CHANNEL + rim)),
        edge(...span(OUTER, OUTER + rim), -SIDE, SIDE),
        edge(...span(INNER - rim, INNER), CHANNEL, SIDE),
        edge(...span(INNER - rim, INNER), -SIDE, -CHANNEL),
      ];
    }),
    // Two ways out of each pool.
    ...steps(-5.5, SIDE, 1),
    ...steps(-12, -SIDE, -1),
    ...steps(5.5, -SIDE, -1),
    ...steps(12, SIDE, 1),
    // Floating mats to stand on.
    ...twice(MAT.x, MAT.z, (x, z) => [box([1.9, 0.25, 1.9], [x, MAT.top - 0.125, z], 'toyYellow')]),
  ];
}

function bridge(): MapPiece[] {
  return [
    box([5, 0.2, CHANNEL * 2 + 1.4], [0, BRIDGE_TOP - 0.1, 0], 'wood'),
    ...twice(-2.44, 2, (x, z) => [
      post(x, z, 1.2, 'toyRed'),
      post(-x, z, 1.2, 'toyRed'),
      box([0.12, 0.14, 4], [x, 1.05, 0], 'toyYellow'),
      ...[z, -z].map((end): MapPiece => ({ shape: 'sphere', color: 'toyYellow', radius: 0.2, position: [x, 1.3, end] })),
    ]),
  ];
}

/** A roofed tower with a ramp from the middle and a slide down to the pool. */
function slideTower(x: number, z: number): MapPiece[] {
  const { deck } = TOWER;
  // Points from the tower to the pool, and from the ramp to the tower.
  const to = Math.sign(-z);
  const color: ColorName = z > 0 ? 'toyBlue' : 'toyOrange';
  const from: Triple = [x, deck - LIP, z + to * 1.6];
  const end: Triple = [x, 0.05, to * -(SIDE + 0.2)];
  return [
    box([3.4, 0.25, 3.4], [x, deck - 0.125, z], 'toyYellow'),
    ...corners(x, z, 1.5).map(([px, pz]) => post(px, pz, deck + 2.4, 'white')),
    { shape: 'cone', radius: 2.7, height: 1.5, position: [x, deck + 3.15, z], color },
    // Rails on the two closed sides.
    box([3.4, 0.8, 0.12], [x, deck + 0.4, z - to * 1.64], color),
    box([0.12, 0.8, 3.2], [x + to * 1.64, deck + 0.4, z], color),
    plank([x - to * 6.7, 0, z], [x - to * 1.6, deck - LIP, z], { width: 1.8, thickness: 0.2, color: 'toyGreen' }),
    plank(from, end, { width: 1.3, thickness: 0.15, color: 'water' }),
    ...[-0.72, 0.72].map((side) => plank(from, end, { width: 0.14, thickness: 0.5, side, raise: 0.35, color })),
  ];
}

/** Drops in the air. Everything passes through them. */
const drop = (position: Triple, radius: number): MapPiece => ({ shape: 'sphere', color: 'bubble', radius, position, solid: false, outline: false, small: true });

/** A wet floor with jets of water and a big mushroom from which it rains. Level with the ground, so it slows nobody. */
function splashArea(x: number, z: number): MapPiece[] {
  const { radius, top } = SPLASH;
  const away = Math.sign(z);
  const jet = (dx: number, dz: number, height: number): MapPiece[] => [
    { shape: 'cylinder', color: 'white', radius: 0.2, height: 0.04, position: [x + dx, top + 0.02, z + dz] },
    { shape: 'cone', color: 'water', radius: 0.14, height, position: [x + dx, top + height / 2, z + dz], solid: false, outline: false },
    ...Array.from({ length: 10 }, (_, i) => {
      // Two rings that fall outwards.
      const angle = (i / 5) * Math.PI * 2 + (i < 5 ? 0 : 0.6);
      const [reach, y] = i < 5 ? [0.18, height * 0.98] : [0.42, height * 0.72];
      return drop([x + dx + Math.cos(angle) * reach, top + y, z + dz + Math.sin(angle) * reach], i < 5 ? 0.1 : 0.07);
    }),
  ];
  const mushroom = z + away * 2;
  return [
    { shape: 'cylinder', color: 'white', radius: radius + 0.3, height: 0.03, position: [x, 0.015, z], grounded: true, outline: false },
    { shape: 'cylinder', color: 'water', radius, height: top, position: [x, top / 2, z], grounded: true, outline: false },
    { shape: 'cylinder', color: 'white', radius: 0.28, height: 2.6, position: [x, 1.3, mushroom], grounded: true },
    { shape: 'cone', color: 'toyRed', radius: 1.5, height: 0.9, position: [x, 3, mushroom] },
    ...Array.from({ length: 12 }, (_, i) => {
      const angle = (i / 12) * Math.PI * 2;
      return [0.5, 1.2, 1.9].map((y) =>
        drop([x + Math.cos(angle) * 1.35, y + (i % 3) * 0.2, mushroom + Math.sin(angle) * 1.35], 0.06),
      );
    }).flat(),
    ...jet(-2.4, 0, 1.5),
    ...jet(2.4, 0, 1.5),
    ...jet(0, -away * 2.4, 1.1),
  ];
}

/** Things to hide behind. */
function cover(): MapPiece[] {
  const huts: ColorName[] = ['toyBlue', 'toyYellow', 'pink'];
  const rings = (colors: readonly ColorName[]) => (x: number, z: number): MapPiece[] =>
    colors.map((color, i): MapPiece => ({
      shape: 'cylinder', color, radius: 0.8, height: 0.36, position: [x + (i % 2) * 0.08, 0.18 + i * 0.36, z], grounded: i === 0,
    }));
  return [
    // Changing huts in a row.
    ...twice(17.7, 10, (x, z) => {
      const side = Math.sign(x);
      return huts.flatMap((color, i): MapPiece[] => {
        const place = z + (i - 1) * 2;
        return [
          box([1.7, 2.2, 1.7], [x, 1.1, place], color, { grounded: true }),
          box([0.06, 1.7, 0.9], [x - side * 0.88, 0.87, place], 'white', { solid: false }),
          plank([x, 2.15, place - 1.05], [x, 2.75, place], { width: 2, thickness: 0.12, color: 'white' }),
          plank([x, 2.15, place + 1.05], [x, 2.75, place], { width: 2, thickness: 0.12, color: 'white' }),
        ];
      });
    }),
    // A bar for juice.
    ...twice(BAR.x, BAR.z, (x, z) => [
      box([3, BAR.height - 0.12, 0.7], [x, (BAR.height - 0.12) / 2, z], 'toyPurple', { grounded: true }),
      box([3.2, 0.12, 0.9], [x, BAR.height - 0.06, z], 'white'),
      ...[-1.1, 1.1].map((dx, i): MapPiece => ({
        shape: 'cylinder', color: i ? 'toyOrange' : 'pink', radius: 0.11, height: 0.32, position: [x + dx, BAR.height + 0.16, z],
      })),
    ]),
    ...twice(4.6, 7.4, rings(['toyRed', 'white', 'toyRed', 'white'])),
    ...twice(-15.3, 4.9, rings(['toyGreen', 'toyYellow', 'toyGreen'])),
    ...twice(5.2, 13.2, rings(['toyPurple', 'white', 'toyPurple'])),
    // Loungers under a parasol.
    ...twice(-15.8, 15.6, (x, z) => [
      post(x, z, 2.6, 'white'),
      { shape: 'cone', color: 'toyOrange', radius: 1.7, height: 0.7, position: [x, 2.85, z] },
      ...[-0.9, 0.9].flatMap((dx) => [
        box([0.8, 0.35, 1.9], [x + dx, 0.175, z], 'white', { grounded: true }),
        box([0.8, 0.12, 0.8], [x + dx, 0.6, z + Math.sign(z) * 0.75], 'toyBlue', { rotation: [-Math.sign(z) * 40, 0, 0] }),
      ]),
    ]),
    ...twice(-17.7, 11.5, (x, z) => palm(x, z, 4.2, 0.3)),
    ...twice(7, 17.6, (x, z) => palm(x, z, 3.8, 1)),
    ...twice(17.6, 5.6, (x, z) => palm(x, z, 4.4, 0.7)),
  ];
}

/** Behind the fence: more palms, and slides too big for this park. */
function scenery(): MapPiece[] {
  const bigSlide = (x: number, z: number, height: number, color: ColorName): MapPiece[] => {
    const end = z * 0.55;
    return [
      ...corners(x, z, 1.6).map(([px, pz]) => post(px, pz, height, 'white')),
      box([4, 0.4, 4], [x, height, z], 'toyYellow'),
      { shape: 'cone', color, radius: 3, height: 2.4, position: [x, height + 3.6, z] },
      ...corners(x, z, 1.6).map(([px, pz]): MapPiece => ({
        shape: 'cylinder', color: 'white', radius: 0.12, height: 2.4, position: [px, height + 1.2, pz],
      })),
      plank([x, height, z - Math.sign(z) * 2], [x + 12, 0, z - (z - end) * 0.2], { width: 2.2, thickness: 0.3, color }),
    ];
  };
  return [
    ...bigSlide(-34, -34, 13, 'toyRed'),
    ...bigSlide(22, -40, 11, 'toyPurple'),
    ...bigSlide(-20, 40, 12, 'toyGreen'),
    ...([
      [-25, -12, 6.5], [-24, 8, 7], [-12, -26, 6], [6, -25, 7], [25, -14, 6.5], [26, 6, 7.5], [16, 27, 6.5], [-2, 26, 7], [-28, 24, 6], [30, 22, 7],
    ] as const).flatMap(([x, z, height], i) => palm(x, z, height, i)),
  ];
}

const TARGET_PLACEMENTS: readonly TargetPlacement[] = [
  // On one tower, under the other, over the pool, at the fountains, and around.
  { kind: 'balloon', color: 'toyPurple', position: [TOWER.x, TOWER.deck + 1.4, TOWER.z] },
  { kind: 'balloon', color: 'toyRed', position: [-TOWER.x, 1.4, -TOWER.z] },
  { kind: 'balloon', color: 'toyYellow', position: [-12, 1.6, -0.8], motion: { offset: [7, 0, 0], period: 7 } },
  { kind: 'balloon', color: 'toyOrange', position: [SPLASH.x, 1.8, 10], motion: { offset: [0, 1.5, 0], period: 4 } },
  { kind: 'balloon', color: 'toyGreen', position: [-16.6, 2, -3], motion: { offset: [0, 0, 6], period: 6 } },
  { kind: 'balloon', color: 'toyBlue', position: [3.5, 2, -14] },
  // Swimming, on a mat, on a bar, on the bridge, and on the ground.
  { kind: 'duck', color: 'toyYellow', position: [5.2, SURFACE - 0.05, 2.7], motion: { offset: [5, 0, 0], period: 7 } },
  { kind: 'duck', color: 'toyOrange', position: [MAT.x, MAT.top, MAT.z], yaw: 50 },
  { kind: 'duck', color: 'toyPurple', position: [BAR.x, BAR.height, BAR.z], yaw: 20 },
  { kind: 'duck', color: 'toyYellow', position: [-1.3, BRIDGE_TOP, 0], motion: { offset: [2.6, 0, 0], period: 5 } },
  { kind: 'duck', color: 'toyYellow', position: [-6.5, 0.05, -7], motion: { offset: [-6, 0, 0], period: 7 } },
  { kind: 'duck', color: 'toyYellow', position: [14.8, 0, 14], yaw: -120 },
];

const SOUTH_SPAWNS: ReadonlyArray<readonly [x: number, z: number, yaw: number]> = [
  [0, 16, 0], [-5, 16.6, -10], [4.5, 16.6, 5], [11, 17.2, 15],
];
const SPAWNS: readonly SpawnPoint[] = [
  ...SOUTH_SPAWNS.map(([x, z, yaw]): SpawnPoint => ({ position: [x, 0.05, z], yaw, team: 'blue' })),
  ...SOUTH_SPAWNS.map(([x, z, yaw]): SpawnPoint => ({ position: [-x, 0.05, -z], yaw: yaw + 180, team: 'orange' })),
];

/** Two areas near each base and one between them. */
const ZONES: readonly ZoneConfig[] = [
  { name: 'Slide', centre: [-14, 8], size: [5, 5] },
  { name: 'Fountain', centre: [10.5, 8.5], size: [5, 5] },
  { name: 'Bridge', centre: [0, 0], size: [5, 5] },
  { name: 'Mushroom', centre: [-10.5, -8.5], size: [5, 5] },
  { name: 'Tower', centre: [14, -8], size: [5, 5] },
];

const WAYPOINTS: readonly Triple[] = [
  [0, 5], [0.4, 10.5], [0, 14.4], [-5.5, 6], [-12.6, 6.8], [-17, 7], [-16.8, 0], [-14.6, 12.4], [-10.5, 15.8], [-5.5, 14.8],
  [7.4, 5.8], [10.5, 7.6], [15.2, 7], [14.8, 14.6], [7.6, 15],
].flatMap(([x, z]): Triple[] => [[x!, 0, z!], [-x!, 0, -z!]]);

export const WATER_PARK: MapConfig = {
  id: 'water-park',
  name: 'Water Park',
  description: 'Two pools with a bridge, high slide towers, fountains and palm trees.',
  spawns: SPAWNS,
  zones: ZONES,
  flags: { blue: [2.4, 0, 14], orange: [-2.4, 0, -14] },
  duck: [0, BRIDGE_TOP, 0],
  pools: POOLS,
  bounds: { min: [-24, -10, -24], max: [24, 30, 24] },
  lighting: { mood: 'noon', sunAngles: [50, 40, 0] },
  ambience: {
    loops: [
      { sound: 'breeze', volume: 0.35 },
      { sound: 'water', volume: 0.6, at: [-8.5, 0], range: 14 },
      { sound: 'water', volume: 0.6, at: [8.5, 0], range: 14 },
      { sound: 'fountain', volume: 0.7, at: [SPLASH.x, SPLASH.z], range: 12 },
      { sound: 'fountain', volume: 0.7, at: [-SPLASH.x, -SPLASH.z], range: 12 },
    ],
    calls: [{ sound: 'songbird', volume: 0.45, pause: [5, 13] }],
  },
  butterflies: [[-15, 13], [15, -13]],
  pieces: [
    ...ground(),
    ...pools(),
    ...bridge(),
    ...twice(TOWER.x, TOWER.z, slideTower),
    ...twice(SPLASH.x, SPLASH.z, splashArea),
    ...cover(),
    ...fence(HALF, ['white', 'toyBlue']),
    ...scenery(),
  ],
  targets: TARGET_PLACEMENTS,
  waypoints: WAYPOINTS,
  barriers: barriers(HALF),
};
