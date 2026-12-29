import type { ColorName } from '../../style/VisualStyle';
import type { TargetPlacement } from '../../targets/TargetConfig';
import type { ZoneConfig } from '../../territory/Territory';
import type { Triple } from '../../utils/MathUtils';
import type { MapConfig, MapPiece, Trampoline } from '../MapConfig';
import { barriers, bothWays, box, corners, fence, groundWithPools, halves, plank, post, spawnsFor } from '../pieces';

/**
 * A big map. Only the southern half is described here, with the landing pad of
 * the blue team; the northern one is the same, turned by 180 degrees.
 */

/** Distance from the centre to each fence. */
const HALF = 39;
const GROUND = 120;
/** Boards meet decks slightly below the top, so their outlines do not poke through. */
const LIP = 0.03;

const DOME = { radius: 10.5, height: 8.5 };
const HANGAR = { x: 7, front: 32, back: 37, top: 3 };
const GREENHOUSE = { x: 20, z: 6, half: 5 };
const LOOKOUTS = [{ x: -30.6, z: 14.6 }, { x: -13.6, z: 14.4 }] as const;
const LOOKOUT_TOP = 3;
/** Moon jumps: one beside each lookout, and one to the roof of the hangar. */
const JUMPS: readonly Trampoline[] = [
  { position: [-26.6, 0.42, 14.6], radius: 1.3, height: 4.2 },
  { position: [-17.6, 0.42, 14.4], radius: 1.3, height: 4.2 },
  { position: [-9.6, 0.42, 34.5], radius: 1.3, height: 4.2 },
];

/** Stands on high legs, so that everybody can walk through below. */
function rocket(): MapPiece[] {
  const from = 2.8;
  return [
    { shape: 'cylinder', color: 'white', radius: 4.4, height: 0.03, position: [0, 0.015, 0], grounded: true, outline: false },
    { shape: 'cylinder', color: 'toyYellow', radius: 3.8, height: 0.04, position: [0, 0.02, 0], outline: false },
    { shape: 'cylinder', color: 'black', radius: 0.8, height: 0.5, position: [0, from - 0.2, 0] },
    { shape: 'cylinder', color: 'white', radius: 1.4, height: 5, position: [0, from + 2.5, 0] },
    { shape: 'cylinder', color: 'toyRed', radius: 1.44, height: 0.7, position: [0, from + 1, 0], solid: false },
    { shape: 'cone', color: 'toyRed', radius: 1.5, height: 2.6, position: [0, from + 6.3, 0] },
    ...[0, 1, 2, 3].map((side): MapPiece => {
      const angle = (side * Math.PI) / 2;
      return { shape: 'sphere', color: 'bubble', radius: 0.5, position: [Math.sin(angle) * 1.15, from + 3.4, Math.cos(angle) * 1.15], solid: false };
    }),
    ...corners(0, 0, 1).map(([x, z]) =>
      plank([x * 2.2, 0, z * 2.2], [x * 0.9, from + 1, z * 0.9], { width: 0.45, thickness: 0.45, color: 'toyRed' }),
    ),
  ];
}

/** Eight ribs that meet above the rocket. The gaps are open, some with a low wall. */
function dome(): MapPiece[] {
  const { radius, height } = DOME;
  const steps = 5;
  const point = (angle: number, step: number): Triple => {
    const rise = (step / steps) * (Math.PI / 2) * 0.86;
    return [Math.sin(angle) * Math.cos(rise) * radius, Math.sin(rise) * (height + 3), Math.cos(angle) * Math.cos(rise) * radius];
  };
  return Array.from({ length: 4 }, (_, rib) => {
    const angle = ((rib + 0.5) * Math.PI) / 4 - Math.PI / 2;
    return [
      ...Array.from({ length: steps }, (__, i) =>
        plank(point(angle, i), point(angle, i + 1), { width: 0.5, thickness: 0.4, color: rib % 2 ? 'toyBlue' : 'white' }),
      ),
      { shape: 'cylinder', color: 'grey', radius: 0.6, height: 0.9, position: [Math.sin(angle) * radius, 0.45, Math.cos(angle) * radius], grounded: true } as const,
    ];
  }).flat().concat(
    [-45, 45].map((degrees) => {
      const angle = (degrees * Math.PI) / 180;
      return box([4.4, 1.3, 0.4], [Math.sin(angle) * (radius - 0.6), 0.65, Math.cos(angle) * (radius - 0.6)], 'bubble', { rotation: [0, degrees, 0], grounded: true });
    }),
  );
}

/** The pad where the team starts, and a hangar whose roof can be reached. */
function base(): MapPiece[] {
  const { x, front, back, top } = HANGAR;
  const depth = back - front;
  const middle = (front + back) / 2;
  return [
    { shape: 'cylinder', color: 'white', radius: 4.6, height: 0.03, position: [0, 0.015, 26.4], grounded: true, outline: false },
    { shape: 'cylinder', color: 'toyBlue', radius: 4.1, height: 0.04, position: [0, 0.02, 26.4], outline: false },
    { shape: 'cylinder', color: 'white', radius: 1.6, height: 0.05, position: [0, 0.025, 26.4], outline: false },
    ...[-x, x].map((side) => box([0.4, top - 0.3, depth], [side, (top - 0.3) / 2, middle], 'white', { grounded: true })),
    box([x * 2, top - 0.3, 0.4], [0, (top - 0.3) / 2, back - 0.2], 'white', { grounded: true }),
    box([x * 2 + 0.8, 0.3, depth + 0.6], [0, top - 0.15, middle], 'toyBlue'),
    ...[-4, 0, 4].map((dx) => box([2, 0.5, 0.4], [dx, top + 0.25, front], 'white', { grounded: true })),
    plank([13.4, 0, middle], [x + 0.3, top - LIP, middle], { width: 2, thickness: 0.2, color: 'grey' }),
    // A small shuttle inside.
    box([1.8, 0.9, 2.6], [3.6, 0.75, 35], 'toyBlue', { grounded: true }),
    { shape: 'sphere', color: 'bubble', radius: 0.7, position: [3.6, 1.2, 34.6] },
    ...crates(-4.6, 35.4),
    // A dish on the roof.
    { shape: 'cylinder', color: 'grey', radius: 0.2, height: 1.2, position: [-4.6, top + 0.6, 35.8], grounded: true },
    { shape: 'cone', color: 'white', radius: 1.2, height: 0.7, position: [-4.6, top + 1.5, 35.8], rotation: [150, 0, 0] },
  ];
}

function crates(x: number, z: number): MapPiece[] {
  return [
    box([1.2, 1.2, 1.2], [x, 0.6, z], 'toyYellow', { grounded: true }),
    box([0.9, 0.9, 0.9], [x + 1.2, 0.45, z + 0.3], 'toyRed', { grounded: true }),
    box([0.8, 0.8, 0.8], [x + 0.1, 1.6, z], 'toyPurple', { rotation: [0, 25, 0] }),
  ];
}

/** Walls on both sides and a roof, along x or z. */
function tunnel(x: number, z: number, along: 'x' | 'z', length: number, color: ColorName): MapPiece[] {
  const width = 3.6;
  const height = 2.7;
  const size = (across: number, y: number, far: number): Triple => (along === 'z' ? [across, y, far] : [far, y, across]);
  const at = (across: number, y: number, far = 0): Triple => (along === 'z' ? [x + across, y, z + far] : [x + far, y, z + across]);
  return [
    ...[-1, 1].flatMap((side) => [
      box(size(0.3, height, length), at(side * (width / 2), height / 2), 'white', { grounded: true }),
      // A row of windows.
      box(size(0.32, 0.5, length + 0.1), at(side * (width / 2 + 0.02), 1.5), 'bubble', { solid: false }),
    ]),
    box(size(width + 0.5, 0.3, length + 0.2), at(0, height + 0.15), color),
    ...[-1, 1].flatMap((end) => [-1, 1].map((side) => box(size(0.5, height + 0.3, 0.5), at(side * (width / 2 + 0.1), (height + 0.3) / 2, (end * length) / 2), color, { grounded: true }))),
  ];
}

/** Frames without glass around rows of plants. */
function greenhouse(): MapPiece[] {
  const { x, z, half } = GREENHOUSE;
  const height = 3.2;
  const plants = (px: number, pz: number, along: 'x' | 'z'): MapPiece[] => [
    box(along === 'x' ? [3.4, 0.8, 1] : [1, 0.8, 3.4], [px, 0.4, pz], 'wood', { grounded: true }),
    ...[-1.1, 0, 1.1].map((d, i): MapPiece => ({
      shape: 'cone', color: i % 2 ? 'mint' : 'toyGreen', radius: 0.45, height: 1.2, position: along === 'x' ? [px + d, 1.4, pz] : [px, 1.4, pz + d],
    })),
  ];
  return [
    ...corners(x, z, half).map(([px, pz]) => post(px, pz, height, 'mint')),
    ...[-half, half].flatMap((side) => [
      box([half * 2, 0.2, 0.2], [x, height, z + side], 'mint'),
      box([0.2, 0.2, half * 2], [x + side, height, z], 'mint'),
      plank([x + side, height, z - half], [x, height + 1.8, z - half], { width: 0.2, thickness: 0.2, color: 'mint' }),
      plank([x + side, height, z + half], [x, height + 1.8, z + half], { width: 0.2, thickness: 0.2, color: 'mint' }),
    ]),
    box([0.2, 0.2, half * 2], [x, height + 1.8, z], 'mint'),
    ...plants(x - 2.6, z - 4.2, 'x'), ...plants(x + 2.6, z + 4.2, 'x'),
    ...plants(x + 4.2, z - 2, 'z'), ...plants(x - 4.2, z + 2.2, 'z'),
  ];
}

/** Craters: rings of low rocks with moon jumps between them. */
function craters(): MapPiece[] {
  const ring = (x: number, z: number, radius: number): MapPiece[] =>
    [0.4, 1, 1.6, 2.6, 3.5, 4.1, 4.7, 5.8].map((angle, i): MapPiece => ({
      shape: 'sphere', color: 'grey', radius: 0.6 + (i % 3) * 0.15, position: [x + Math.cos(angle) * radius, 0.15, z + Math.sin(angle) * radius],
    }));
  return [
    ...ring(-20, 6.6, 4.9),
    ...LOOKOUTS.flatMap(({ x, z }): MapPiece[] => [
      { shape: 'cylinder', color: 'grey', radius: 1.2, height: LOOKOUT_TOP - 0.3, position: [x, (LOOKOUT_TOP - 0.3) / 2, z], grounded: true },
      { shape: 'cylinder', color: 'toyPurple', radius: 2.1, height: 0.3, position: [x, LOOKOUT_TOP - 0.15, z] },
    ]),
    ...JUMPS.flatMap(({ position: [x, top, z], radius }): MapPiece[] => [
      { shape: 'cylinder', color: 'toyPurple', radius: radius + 0.25, height: top - 0.04, position: [x, (top - 0.04) / 2, z], grounded: true },
      { shape: 'cylinder', color: 'mint', radius, height: 0.04, position: [x, top - 0.02, z], outline: false },
    ]),
  ];
}

function rover(x: number, z: number, color: ColorName): MapPiece[] {
  return [
    box([2.2, 0.8, 3.4], [x, 0.95, z], color),
    box([1.8, 0.8, 1.5], [x, 1.7, z - 0.5], 'bubble'),
    ...[-1.2, 0, 1.2].flatMap((dz) => [-1.2, 1.2].map((dx): MapPiece => ({
      shape: 'cylinder', color: 'black', radius: 0.5, height: 0.4, position: [x + dx, 0.5, z + dz], rotation: [0, 0, 90],
    }))),
    post(x + 0.7, z + 1.2, 2.6, 'white'),
  ];
}

/** Tilted boards that follow the sun. They reach down to the ground. */
function solarPanel(x: number, z: number): MapPiece[] {
  return [
    box([4, 0.15, 2.4], [x, 1.1, z], 'toyBlue', { rotation: [50, 0, 0] }),
    box([4.1, 0.14, 0.12], [x, 1.12, z], 'white', { rotation: [50, 0, 0] }),
    ...[-1.2, 1.2].map((dx) => post(x + dx, z - 0.5, 1.3, 'grey')),
  ];
}

const rock = (x: number, z: number, radius: number): MapPiece => ({ shape: 'sphere', color: 'grey', radius, position: [x, radius * 0.3, z] });

/** Things to hide behind, every few steps. */
function cover(): MapPiece[] {
  return [
    ...tunnel(20, 17, 'z', 8, 'toyOrange'),
    ...tunnel(-14, 22.4, 'x', 8, 'toyYellow'),
    // In front of the pad.
    ...solarPanel(0, 18.4), ...crates(7.4, 17.6), rock(-6, 15.4, 1.1),
    // Rover yard.
    ...rover(26.4, 25.4, 'toyRed'), ...rover(33.4, 30.6, 'toyYellow'), ...rover(18.6, 31.4, 'toyGreen'),
    ...crates(13.4, 24), ...crates(31, 20.6), ...crates(25.4, 34.4), rock(35.4, 23.4, 1.3), rock(13.6, 29, 0.9),
    // East, level with the rocket.
    ...solarPanel(29.6, 11), ...solarPanel(33, 3), rock(35.4, 15, 1.4), rock(28.6, 0.8, 1.1), ...crates(14, 13.8),
    // Rocks in the west.
    rock(-34.6, 6, 1.6), rock(-28.6, 7.4, 1), rock(-35.4, 20.6, 1.3), rock(-26, 20, 1.2), rock(-22, 29.4, 1.5), rock(-31.4, 27, 1.7),
    rock(-15.4, 30, 1.1), rock(-26.4, 35, 1.3), rock(-35.4, 34.4, 1.5), rock(-11.4, 10.6, 0.9),
    ...solarPanel(-28.6, 31), ...solarPanel(-17.4, 35.4),
  ];
}

/** Far away: hills of the moon, and other stations. Only for looking at. */
function scenery(): MapPiece[] {
  const hillAt = (x: number, z: number, radius: number): MapPiece => ({ shape: 'sphere', color: 'grey', radius, position: [x, -radius * 0.65, z] });
  const farDome = (x: number, z: number, radius: number, color: ColorName): MapPiece[] => [
    { shape: 'sphere', color: 'white', radius, position: [x, 0, z] },
    { shape: 'cylinder', color, radius: radius + 0.4, height: 1.6, position: [x, 0.8, z] },
  ];
  return [
    hillAt(-72, 30, 26), hillAt(-40, 78, 28), hillAt(38, 84, 30), hillAt(76, 38, 24),
    ...farDome(-52, 6, 5, 'toyPurple'), ...farDome(-14, 54, 6, 'mint'), ...farDome(54, 20, 6, 'toyRed'),
  ].map((piece) => ({ ...piece, solid: false }));
}

/** Two planets in the sky, one with a ring. */
function planets(): MapPiece[] {
  return ([
    { shape: 'sphere', color: 'toyOrange', radius: 13, position: [-70, 62, -110] },
    { shape: 'cylinder', color: 'toyYellow', radius: 22, height: 0.6, position: [-70, 62, -110], rotation: [22, 0, 14] },
    { shape: 'sphere', color: 'mint', radius: 8, position: [80, 54, 100] },
  ] satisfies MapPiece[]).map((piece) => ({ ...piece, solid: false }));
}

const TARGET_PLACEMENTS: readonly TargetPlacement[] = [
  // Around the rocket.
  { kind: 'balloon', color: 'toyPurple', position: [5, 1.8, 3], motion: { offset: [0, 1.4, 0], period: 4 } },
  { kind: 'duck', color: 'toyYellow', position: [-3, 0, -5.4], motion: { offset: [6, 0, 0], period: 7 } },
  { kind: 'duck', color: 'toyOrange', position: [-6, 0, 1], yaw: 60 },
  // In the greenhouses and craters.
  { kind: 'balloon', color: 'toyGreen', position: [20, 1.8, 6] },
  { kind: 'duck', color: 'toyYellow', position: [-22, 0, -6], motion: { offset: [4, 0, 0], period: 6 } },
  { kind: 'balloon', color: 'toyOrange', position: [-20, 1.8, 6.6], motion: { offset: [0, 1.6, 0], period: 4 } },
  { kind: 'balloon', color: 'toyBlue', position: [20, 1.8, -6.6], motion: { offset: [0, 1.6, 0], period: 4 } },
  // On a lookout, on a roof and in a tunnel.
  { kind: 'duck', color: 'toyPurple', position: [LOOKOUTS[0].x, LOOKOUT_TOP, LOOKOUTS[0].z], yaw: 120 },
  { kind: 'balloon', color: 'toyRed', position: [3, 4.6, 34.6] },
  { kind: 'balloon', color: 'toyYellow', position: [20, 1.4, 14.6], motion: { offset: [0, 0, 4.6], period: 6 } },
  { kind: 'duck', color: 'toyOrange', position: [16, 0, -22.4], motion: { offset: [-4, 0, 0], period: 6 } },
  // Yards and rocks.
  { kind: 'duck', color: 'toyYellow', position: [22, 0, 28.6], motion: { offset: [7, 0, 0], period: 8 } },
  { kind: 'balloon', color: 'toyPurple', position: [31, 1.8, 15.6] },
  { kind: 'balloon', color: 'toyRed', position: [-25, 1.8, 24.6], motion: { offset: [-5, 0, 0], period: 7 } },
  { kind: 'duck', color: 'toyPurple', position: [-31, 0, 1], yaw: 90 },
  { kind: 'balloon', color: 'toyBlue', position: [-22, 1.8, -28.6], motion: { offset: [-5, 0, 0], period: 7 } },
  { kind: 'duck', color: 'toyYellow', position: [25, 0, -24.6], motion: { offset: [5, 0, 0], period: 7 } },
  { kind: 'balloon', color: 'toyGreen', position: [-6.6, 1.8, 19.6] },
];

/** The rocket, and two areas on either side of it for each team. */
const ZONES: readonly ZoneConfig[] = [
  { name: 'Greenhouse', centre: [20, 6], size: [6, 6] },
  { name: 'Craters', centre: [-20, 6.6], size: [6, 6] },
  { name: 'Rocket', centre: [0, 0], size: [6, 6] },
  { name: 'Plants', centre: [-20, -6], size: [6, 6] },
  { name: 'Moon rocks', centre: [20, -6.6], size: [6, 6] },
];

const WAYPOINTS = bothWays([
  // From the pad to the rocket.
  [0, 21.6], [-4.4, 18], [4.4, 18], [0, 14], [0, 7], [6.6, 0], [12.6, 0], [9.6, 13],
  // Through the hangar.
  [0, 34], [-5, 33], [10.6, 30.8], [-10.6, 30.8],
  // East: greenhouse, tunnel and rover yard.
  [14, 8.6], [20, 0.4], [24.6, -0.4], [26.6, 8], [20, 12], [20, 17], [20, 22.4], [25, 13.6], [31, 6.6], [35.6, 9.6], [31.6, 17],
  [26, 20.4], [14.6, 20], [16.6, 27.4], [23, 29.4], [30, 27.4], [33.6, 25], [29.6, 33.4], [21.8, 34.6], [35.6, 35.4], [14.6, 34.6],
  // West: craters, tunnel and rocks.
  [-13.4, 4], [-20, 0.8], [-26.6, 3.4], [-22.2, 11.8], [-22, 17.6], [-31, 9.8], [-35.4, 13], [-31, 20.6],
  [-8.4, 22.4], [-14, 22.4], [-19.6, 22.4], [-26.6, 24.6], [-18.6, 26.6], [-10.6, 26.4], [-35, 29.4], [-23.6, 32.4], [-30.6, 35],
]);

export const SPACE_STATION: MapConfig = {
  id: 'space-station',
  name: 'Space Station',
  description: 'Big moon base with a rocket, tunnels, greenhouses, rovers and moon jumps onto high lookouts.',
  spawns: spawnsFor([[-3.6, 30, 0], [3.6, 30, 0], [-7.6, 28, -10], [7.6, 28, 10]]),
  zones: ZONES,
  flags: { blue: [0, 0, 26.4], orange: [0, 0, -26.4] },
  duck: [0, 0, 0],
  trampolines: JUMPS.flatMap((jump) => {
    const [x, y, z] = jump.position;
    return [jump, { ...jump, position: [-x, y, -z] as const }];
  }),
  bounds: { min: [-44, -10, -44], max: [44, 30, 44] },
  lighting: { mood: 'space', sunAngles: [46, 35, 0] },
  ambience: {
    loops: [{ sound: 'station', volume: 0.5 }],
    calls: [{ sound: 'chime', volume: 0.45, pause: [9, 20] }],
  },
  pieces: [
    ...groundWithPools(GROUND, [], 'sand', 'sand'),
    ...rocket(),
    ...halves([...dome(), ...base(), ...greenhouse(), ...craters(), ...cover(), ...scenery()]),
    ...planets(),
    ...fence(HALF, ['toyPurple', 'white'], 3),
  ],
  targets: TARGET_PLACEMENTS,
  waypoints: WAYPOINTS,
  meetingPoints: [[0, 0, 0], ...bothWays([[0, 14], [20, 0.4]])] satisfies Triple[],
  barriers: barriers(HALF),
};
