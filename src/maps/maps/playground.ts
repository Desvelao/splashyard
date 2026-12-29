import type { ColorName } from '../../style/VisualStyle';
import type { TargetPlacement } from '../../targets/TargetConfig';
import type { ZoneConfig } from '../../territory/Territory';
import type { Triple } from '../../utils/MathUtils';
import type { MapConfig, MapPiece, Swing } from '../MapConfig';
import { barriers, box, corners, fence, plank, post, tree } from '../pieces';
import type { SpawnPoint } from '../spawns';

/** Distance from the centre to each fence. */
const HALF = 20;
const TOWER_DECK = 2.4;
const LOW_DECK = 1.2;
/** Boards meet decks slightly below the top, so their outlines do not poke through. */
const LIP = 0.03;

/** Tall roofed tower in the middle: ramp from the south, slide to the east. */
function tower(): MapPiece[] {
  const top = TOWER_DECK;
  const slideFrom: Triple = [1.6, top - LIP, 0];
  const slideTo: Triple = [6.4, 0.05, 0];
  return [
    box([3.4, 0.25, 3.4], [0, top - 0.125, 0], 'toyYellow'),
    ...corners(0, 0, 1.5).map(([x, z]) => post(x, z, top + 2.4, 'toyBlue')),
    { shape: 'cone', radius: 2.7, height: 1.5, position: [0, top + 3.15, 0], color: 'toyRed' },
    plank([0, 0, 6.6], [0, top - LIP, 1.6], { width: 1.8, thickness: 0.2, color: 'toyGreen' }),
    plank(slideFrom, slideTo, { width: 1.3, thickness: 0.15, color: 'toyRed' }),
    ...[-0.72, 0.72].map((side) =>
      plank(slideFrom, slideTo, { width: 0.14, thickness: 0.5, side, raise: 0.35, color: 'toyOrange' }),
    ),
  ];
}

/** Low platform to the west, linked to the tower by a sloping bridge. */
function lowPlatform(): MapPiece[] {
  const x = -9;
  return [
    box([4, 0.25, 4], [x, LOW_DECK - 0.125, 0], 'toyPurple'),
    ...corners(x, 0, 1.8).map(([px, pz]) => post(px, pz, LOW_DECK + 0.8, 'toyOrange')),
    plank([x, 0, 4.9], [x, LOW_DECK - LIP, 1.9], { width: 1.8, thickness: 0.2, color: 'toyGreen' }),
    plank([x + 1.9, LOW_DECK - LIP, 0], [-1.6, TOWER_DECK - LIP, 0], { width: 1.5, thickness: 0.18, color: 'wood' }),
  ];
}

function sandbox(): MapPiece[] {
  const [x, z] = [10, 8];
  const edge = 3;
  return [
    box([edge * 2, 0.1, edge * 2], [x, 0.05, z], 'sand', { outline: false }),
    ...[-edge, edge].flatMap((offset) => [
      box([edge * 2 + 0.4, 0.25, 0.4], [x, 0.125, z + offset], 'toyRed', { grounded: true }),
      box([0.4, 0.25, edge * 2 - 0.4], [x + offset, 0.125, z], 'toyRed', { grounded: true }),
    ]),
  ];
}

/** Crates stacked as jumping steps. */
function crates(): MapPiece[] {
  return [
    box([1.8, 1, 1.8], [-9, 0.5, -10], 'wood', { grounded: true, rotation: [0, 12, 0] }),
    box([2, 2, 2], [-11.2, 1, -10.6], 'toyBlue', { grounded: true }),
    box([1.2, 1, 1.2], [-11.3, 2.5, -10.7], 'toyYellow', { grounded: true, rotation: [0, 20, 0] }),
    box([1, 1, 1], [12, 0.5, -4], 'toyGreen', { grounded: true, rotation: [0, -25, 0] }),
    box([1.4, 1.4, 1.4], [-13, 0.7, 11], 'toyRed', { grounded: true, rotation: [0, 30, 0] }),
  ];
}

/** A walk-through tunnel of coloured arches. */
function tunnel(): MapPiece[] {
  const colors: ColorName[] = ['toyRed', 'toyYellow', 'toyBlue', 'toyPurple'];
  return colors.flatMap((color, i) => {
    const x = 5 + i * 1.5;
    return [
      box([1.5, 2.2, 0.3], [x, 1.1, -13.2], color, { grounded: true }),
      box([1.5, 2.2, 0.3], [x, 1.1, -10.8], color, { grounded: true }),
      box([1.5, 0.3, 2.7], [x, 2.35, -12], color),
    ];
  });
}

const SWING_X = -17;
const SWING_BAR = 2.7;

function swingFrame(): MapPiece[] {
  const legs = [-5.6, -1.4].flatMap((z) =>
    [-1, 1].map((side) =>
      plank([SWING_X + side * 1.1, 0, z], [SWING_X, SWING_BAR, z], { width: 0.16, thickness: 0.16, color: 'toyRed' }),
    ),
  );
  return [
    ...legs,
    {
      shape: 'cylinder',
      radius: 0.09,
      height: 4.6,
      position: [SWING_X, SWING_BAR, -3.5],
      rotation: [90, 0, 0],
      color: 'toyYellow',
    },
  ];
}

const SWINGS: readonly Swing[] = [
  { position: [SWING_X, SWING_BAR, -4.4], length: 2.1, color: 'toyBlue' },
  { position: [SWING_X, SWING_BAR, -2.6], length: 2.1, color: 'toyGreen' },
];

/** Three platforms, each a jump higher than the last. */
function climbingFrame(): MapPiece[] {
  const size = 1.7;
  const steps: ReadonlyArray<readonly [x: number, z: number, top: number, color: ColorName]> = [
    [16, -5.4, 1, 'toyGreen'],
    [16, -7.1, 2, 'toyYellow'],
    [17.7, -7.1, 3, 'toyRed'],
  ];
  return steps.flatMap(([x, z, top, color]) => [
    box([size, 0.2, size], [x, top - 0.1, z], color),
    ...corners(x, z, size / 2 - 0.15).map(([px, pz]) => post(px, pz, top - 0.05, 'toyBlue')),
  ]);
}

const TARGET_PLACEMENTS: readonly TargetPlacement[] = [
  // On the tower, on the low platform, and around the garden.
  { kind: 'balloon', color: 'toyPurple', position: [0, TOWER_DECK + 1.4, 0] },
  { kind: 'balloon', color: 'toyBlue', position: [-9, LOW_DECK + 1.6, 0] },
  { kind: 'balloon', color: 'toyRed', position: [12, 2, 5], motion: { offset: [0, 1.6, 0], period: 4 } },
  { kind: 'balloon', color: 'toyYellow', position: [14, 2, -8], motion: { offset: [-8, 0, 0], period: 7 } },
  { kind: 'balloon', color: 'toyOrange', position: [-3, 1.8, -14], motion: { offset: [0, 1.8, 0], period: 5 } },
  { kind: 'balloon', color: 'toyRed', position: [-16, 2.2, 14] },
  // In the sandbox, on a crate, under the tower, on the tunnel roof, and two on the grass.
  { kind: 'duck', color: 'toyYellow', position: [10, 0.1, 8], yaw: -40 },
  { kind: 'duck', color: 'toyYellow', position: [-9, 1, -10], yaw: 30 },
  { kind: 'duck', color: 'toyPurple', position: [0, 0, 0], yaw: -90 },
  { kind: 'duck', color: 'toyYellow', position: [5, 2.5, -12], motion: { offset: [4.5, 0, 0], period: 6 } },
  { kind: 'duck', color: 'toyOrange', position: [-4, 0, -7], motion: { offset: [8, 0, 0], period: 8 } },
  { kind: 'duck', color: 'toyYellow', position: [16.5, 0, 0], yaw: -90, motion: { offset: [0, 0, 8], period: 7 } },
];

const WAYPOINTS: readonly Triple[] = [
  [0, 0, 11], [-10, 0, 14], [-16, 0, 9], [-13.5, 0, 0], [-15, 0, -7], [-3.3, 0, -5], [-5, 0, -14], [1, 0, -9],
  [2, 0, -17], [13, 0, -16], [13, 0, -10], [9, 0, -5], [15, 0, 2], [16, 0, 12], [5.5, 0, 3], [3.5, 0, 9],
  [10, 0, 14], [-3, 0, 6], [2.5, 0, -12],
];

const SPAWNS: readonly SpawnPoint[] = [
  { position: [4, 0.05, 15], yaw: 12, team: 'blue' },
  { position: [-2, 0.05, 14], yaw: 0, team: 'blue' },
  { position: [-12, 0.05, 16], yaw: -20, team: 'blue' },
  { position: [12, 0.05, 15], yaw: 25, team: 'blue' },
  { position: [1, 0.05, -16], yaw: 180, team: 'orange' },
  { position: [11, 0.05, -17], yaw: 160, team: 'orange' },
  { position: [-3, 0.05, -18], yaw: 190, team: 'orange' },
  { position: [-11, 0.05, -15], yaw: 215, team: 'orange' },
];

/** Two areas near each base and one between them. */
const ZONES: readonly ZoneConfig[] = [
  { name: 'Sandbox', centre: [10, 8], size: [5, 5] },
  { name: 'Lawn', centre: [-9.5, 9.5], size: [5, 5] },
  { name: 'Slide', centre: [10, 1], size: [5, 5] },
  { name: 'Tunnel', centre: [7.5, -16.5], size: [5, 5] },
  { name: 'Crates', centre: [-5.5, -13], size: [5, 5] },
];

export const PLAYGROUND: MapConfig = {
  id: 'playground',
  name: 'Playground',
  description: 'Slide tower, bridge, swings, climbing frame, tunnel and sandbox.',
  spawns: SPAWNS,
  zones: ZONES,
  flags: { blue: [1, 0, 16.8], orange: [-1, 0, -17] },
  duck: [9, 0, 0],
  swings: SWINGS,
  bounds: { min: [-25, -10, -25], max: [25, 30, 25] },
  lighting: { mood: 'noon', sunAngles: [45, 35, 0] },
  ambience: {
    loops: [{ sound: 'breeze', volume: 0.6 }],
    calls: [
      { sound: 'songbird', volume: 0.6, pause: [3, 9] },
      { sound: 'cuckoo', volume: 0.5, pause: [14, 30] },
      { sound: 'squeak', volume: 0.8, pause: [6, 14] },
    ],
  },
  butterflies: [[-9, 9], [14, -12], [-14, -8], [4, 12]],
  pieces: [
    box([160, 1, 160], [0, -0.5, 0], 'grass', { outline: false }),
    ...tower(),
    ...lowPlatform(),
    ...sandbox(),
    ...crates(),
    ...tunnel(),
    ...swingFrame(),
    ...climbingFrame(),
    ...fence(HALF),
    ...tree(-15, -15, 1.2),
    ...tree(15, -16),
    ...tree(-16, 4),
    ...tree(16, 15.5, 1.1),
    ...tree(-6, 15),
    ...tree(-24, -26, 1.8),
    ...tree(3, -27, 1.6),
    ...tree(26, -23, 2),
  ],
  targets: TARGET_PLACEMENTS,
  waypoints: WAYPOINTS,
  barriers: barriers(HALF),
};
