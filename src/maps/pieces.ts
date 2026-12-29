import type { ColorName } from '../style/VisualStyle';
import { DEG_TO_RAD, type Triple } from '../utils/MathUtils';
import type { MapConfig, MapPiece, Pool } from './MapConfig';
import type { SpawnPoint } from './spawns';

type BoxExtras = Partial<Pick<MapPiece, 'rotation' | 'solid' | 'grounded' | 'outline' | 'sharp'>>;

export const box = (size: Triple, position: Triple, color: ColorName, extra: BoxExtras = {}): MapPiece => ({
  shape: 'box',
  size,
  position,
  color,
  ...extra,
});

export const post = (x: number, z: number, height: number, color: ColorName): MapPiece => ({
  shape: 'cylinder',
  radius: 0.12,
  height,
  position: [x, height / 2, z],
  color,
  grounded: true,
});

export function corners(x: number, z: number, inset: number): Array<[number, number]> {
  return [
    [x - inset, z - inset],
    [x + inset, z - inset],
    [x - inset, z + inset],
    [x + inset, z + inset],
  ];
}

/** The same thing at a place and at the opposite one, for maps that are the same for both teams. */
export const twice = (x: number, z: number, build: (x: number, z: number) => MapPiece[]): MapPiece[] => [...build(x, z), ...build(-x, -z)];

const OTHER_TEAM: Partial<Record<ColorName, ColorName>> = { toyBlue: 'toyOrange', toyOrange: 'toyBlue' };

/** Half of a map, and the same turned by 180 degrees around the centre for the other team, with blue and orange swapped. */
export const halves = (pieces: readonly MapPiece[]): MapPiece[] => [
  ...pieces,
  ...pieces.map((piece): MapPiece => {
    const [x, y, z] = piece.position;
    const [pitch, yaw, roll] = piece.rotation ?? [0, 0, 0];
    return { ...piece, position: [-x, y, -z], rotation: [pitch, yaw + 180, -roll], color: OTHER_TEAM[piece.color] ?? piece.color };
  }),
];

type Corner = readonly [x: number, z: number];

/** Places on the ground, and the opposite ones. */
export const bothWays = (places: readonly Corner[]): Triple[] => places.flatMap(([x, z]): Triple[] => [[x, 0, z], [-x, 0, -z]]);

/** Spawn points of the blue team, and the opposite ones for orange. */
export const spawnsFor = (blue: ReadonlyArray<readonly [x: number, z: number, yaw: number]>): SpawnPoint[] => [
  ...blue.map(([x, z, yaw]): SpawnPoint => ({ position: [x, 0.05, z], yaw, team: 'blue' })),
  ...blue.map(([x, z, yaw]): SpawnPoint => ({ position: [-x, 0.05, -z], yaw: yaw + 180, team: 'orange' })),
];

/** A flat board between two corners, with its top at a height. */
export function slab(min: Corner, max: Corner, top: number, thickness: number, color: ColorName, extra: BoxExtras = {}): MapPiece {
  return box([max[0] - min[0], thickness, max[1] - min[1]], [(min[0] + max[0]) / 2, top - thickness / 2, (min[1] + max[1]) / 2], color, extra);
}

const POOL_DEPTH = 1;

/** A square of ground, `half` metres to each side, with holes for pools, their floors and their water. */
export function groundWithPools(half: number, pools: readonly Pool[], color: ColorName, floor: ColorName): MapPiece[] {
  const flat = { outline: false, sharp: true } as const;
  const cuts = [...new Set([-half, half, ...pools.flatMap(({ min, max }) => [min[0], max[0]])])].sort((a, b) => a - b);
  const strips = cuts.slice(1).flatMap((right, i) => {
    const left = cuts[i]!;
    const holes = pools.filter(({ min, max }) => min[0] <= left && max[0] >= right).sort((a, b) => a.min[1] - b.min[1]);
    const edges = [-half, ...holes.flatMap(({ min, max }) => [min[1], max[1]]), half];
    return Array.from({ length: edges.length / 2 }, (_, k) => slab([left, edges[k * 2]!], [right, edges[k * 2 + 1]!], 0, POOL_DEPTH, color, flat));
  });
  return [
    ...strips,
    ...pools.flatMap(({ min, max, surface }) => [
      slab(min, max, -POOL_DEPTH, 0.2, floor, flat),
      slab(min, max, surface, 0.04, 'water', { ...flat, solid: 'shots' }),
    ]),
  ];
}

interface PlankOptions {
  width: number;
  thickness: number;
  color: ColorName;
  /** Offset to the side, for example for rails. */
  side?: number;
  /** Offset upwards from the line between the end points. */
  raise?: number;
}

/** A sloped board whose top surface runs from one point to another. */
export function plank(from: Triple, to: Triple, options: PlankOptions): MapPiece {
  const [dx, dy, dz] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const yaw = Math.atan2(dx, dz);
  const pitch = -Math.atan2(dy, Math.hypot(dx, dz));
  const [sinYaw, cosYaw] = [Math.sin(yaw), Math.cos(yaw)];
  // Distance from the line to the board's centre, along the board's own up and side axes.
  const up = (options.raise ?? 0) - options.thickness / 2;
  const side = options.side ?? 0;
  return {
    shape: 'box',
    color: options.color,
    size: [options.width, options.thickness, Math.hypot(dx, dy, dz)],
    rotation: [pitch / DEG_TO_RAD, yaw / DEG_TO_RAD, 0],
    position: [
      (from[0] + to[0]) / 2 + up * Math.sin(pitch) * sinYaw + side * cosYaw,
      (from[1] + to[1]) / 2 + up * Math.cos(pitch),
      (from[2] + to[2]) / 2 + up * Math.sin(pitch) * cosYaw - side * sinYaw,
    ],
  };
}

export function tree(x: number, z: number, scale = 1): MapPiece[] {
  const leaf = (dx: number, y: number, dz: number, radius: number): MapPiece => ({
    shape: 'sphere',
    color: 'toyGreen',
    radius: radius * scale,
    position: [x + dx * scale, y * scale, z + dz * scale],
  });
  return [
    {
      shape: 'cylinder',
      color: 'wood',
      radius: 0.25 * scale,
      height: 2.4 * scale,
      position: [x, 1.2 * scale, z],
      grounded: true,
    },
    leaf(0, 3.2, 0, 1.3),
    leaf(0.9, 2.7, 0.3, 0.8),
    leaf(-0.8, 2.8, -0.3, 0.85),
  ];
}

export function palm(x: number, z: number, height: number, turn = 0): MapPiece[] {
  const leaves = 7;
  return [
    ...[0, 1, 2].map((i): MapPiece => ({
      shape: 'cylinder', color: 'wood', radius: 0.26 - i * 0.04, height: height / 3, position: [x, (height / 3) * (i + 0.5), z], grounded: i === 0,
    })),
    ...Array.from({ length: leaves }, (_, i) => {
      const angle = (i / leaves) * Math.PI * 2 + turn;
      const at = (reach: number, y: number): Triple => [x + Math.cos(angle) * reach, y, z + Math.sin(angle) * reach];
      const leaf = { width: 0.5, thickness: 0.1, color: 'toyGreen' } as const;
      return [
        { ...plank(at(0, height), at(1.1, height + 0.4), leaf), solid: false },
        { ...plank(at(1, height + 0.4), at(2.1, height - 0.4), leaf), solid: false },
      ];
    }).flat(),
    ...[0, 2, 4].map((i): MapPiece => ({
      shape: 'sphere', color: 'chocolate', small: true, radius: 0.17, solid: false, position: [x + Math.cos(i + turn) * 0.3, height - 0.2, z + Math.sin(i + turn) * 0.3],
    })),
  ];
}

const PICKET_GAP = 1.6;

/** A square picket fence, `half` metres from the centre to each side. The colours take turns. */
export function fence(half: number, colors: readonly ColorName[] = ['white'], spacing = PICKET_GAP): MapPiece[] {
  const pieces: MapPiece[] = [];
  const count = Math.round((half * 2) / spacing);
  const gap = (half * 2) / count;
  for (const side of [-half, half]) {
    for (let i = 0; i <= count; i++) {
      const along = -half + i * gap;
      const color = colors[i % colors.length]!;
      pieces.push(box([0.4, 1.4, 0.14], [along, 0.7, side], color, { grounded: true }));
      // The corner posts already belong to the other two sides.
      if (i > 0 && i < count) {
        pieces.push(box([0.14, 1.4, 0.4], [side, 0.7, along], color, { grounded: true }));
      }
    }
    pieces.push(box([half * 2, 0.16, 0.08], [0, 0.95, side], 'white'));
    pieces.push(box([0.08, 0.16, half * 2], [side, 0.95, 0], 'white'));
  }
  return pieces;
}

const WALL_HEIGHT = 12;

/** Invisible walls along the fence, high enough that nobody can jump out. */
export function barriers(half: number): MapConfig['barriers'] {
  const length = half * 2 + 2;
  return [-1, 1].flatMap((side) => [
    { position: [side * (half + 0.4), WALL_HEIGHT / 2, 0] as const, size: [1, WALL_HEIGHT, length] as const },
    { position: [0, WALL_HEIGHT / 2, side * (half + 0.4)] as const, size: [length, WALL_HEIGHT, 1] as const },
  ]);
}
