/** The inside of a container, centred on the origin and standing along y. */
export type LiquidShape =
  | { type: 'ball'; radius: number }
  | { type: 'cylinder'; radius: number; height: number };

export interface LiquidGeometry {
  positions: number[];
  normals: number[];
  indices: number[];
}

/** A point of the outline that is turned around the y axis: place and normal. */
type ProfilePoint = readonly [radius: number, y: number, outwards: number, up: number];

const SEGMENTS = 24;
const BANDS = 16;

/** Liquid with a flat surface. `fill` is the share of the container's height, above 0 and up to 1. */
export function liquidGeometry(shape: LiquidShape, fill: number): LiquidGeometry {
  const profile = shape.type === 'ball' ? ballProfile(shape.radius, fill) : cylinderProfile(shape.radius, shape.height, fill);
  const [radius, surface] = profile.at(-1)!;
  return turn([...profile, [radius, surface, 0, 1], [0, surface, 0, 1]]);
}

function ballProfile(radius: number, fill: number): ProfilePoint[] {
  const top = Math.asin(Math.min(1, 2 * fill - 1));
  return Array.from({ length: BANDS + 1 }, (_, i) => {
    const angle = -Math.PI / 2 + ((top + Math.PI / 2) * i) / BANDS;
    const [out, up] = [Math.cos(angle), Math.sin(angle)];
    return [radius * out, radius * up, out, up];
  });
}

function cylinderProfile(radius: number, height: number, fill: number): ProfilePoint[] {
  const bottom = -height / 2;
  return [
    [0, bottom, 0, -1],
    [radius, bottom, 0, -1],
    [radius, bottom, 1, 0],
    [radius, bottom + height * fill, 1, 0],
  ];
}

function turn(profile: readonly ProfilePoint[]): LiquidGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const ring = SEGMENTS + 1;
  profile.forEach(([radius, y, outwards, up], i) => {
    for (let s = 0; s <= SEGMENTS; s++) {
      const angle = (2 * Math.PI * s) / SEGMENTS;
      const [x, z] = [Math.cos(angle), Math.sin(angle)];
      positions.push(radius * x, y, radius * z);
      normals.push(outwards * x, up, outwards * z);
      if (i === 0 || s === SEGMENTS) continue;
      const above = i * ring + s;
      const below = above - ring;
      indices.push(below, above, above + 1, below, above + 1, below + 1);
    }
  });
  return { positions, normals, indices };
}
