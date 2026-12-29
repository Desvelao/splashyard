import type { Size } from './VisualStyle';

export interface MeshData {
  positions: number[];
  normals: number[];
  indices: number[];
}

/** Samples along one axis, dense in the rounded edge regions. */
function axisSamples(half: number, radius: number, segments: number): number[] {
  const samples: number[] = [];
  for (let i = 0; i <= segments; i++) samples.push(-half + (radius * i) / segments);
  for (let i = segments; i >= 0; i--) samples.push(half - (radius * i) / segments);
  return samples;
}

/** A box with rounded edges and corners, centred on the origin. */
export function roundedBox(size: Size, radius: number, segments = 4): MeshData {
  const half = [size[0] / 2, size[1] / 2, size[2] / 2] as const;
  const r = Math.min(radius, ...half);
  const data: MeshData = { positions: [], normals: [], indices: [] };

  for (let axis = 0; axis < 3; axis++) {
    for (const side of [-1, 1]) {
      // u x v points along +axis; swapping them flips the winding for the -axis face.
      const u = (axis + (side > 0 ? 1 : 2)) % 3;
      const v = (axis + (side > 0 ? 2 : 1)) % 3;
      const us = axisSamples(half[u]!, r, segments);
      const vs = axisSamples(half[v]!, r, segments);
      const base = data.positions.length / 3;

      for (const b of vs) {
        for (const a of us) {
          const point = [0, 0, 0];
          point[axis] = side * half[axis]!;
          point[u] = a;
          point[v] = b;
          // Project the sharp box surface onto a sphere around the inner box.
          const inner = point.map((p, i) => Math.max(-(half[i]! - r), Math.min(half[i]! - r, p)));
          const offset = point.map((p, i) => p - inner[i]!);
          const length = Math.hypot(...offset);
          const normal = offset.map((o) => o / length);
          data.positions.push(...inner.map((c, i) => c + normal[i]! * r));
          data.normals.push(...normal);
        }
      }

      for (let j = 0; j < vs.length - 1; j++) {
        for (let i = 0; i < us.length - 1; i++) {
          const a = base + j * us.length + i;
          const c = a + us.length;
          data.indices.push(a, a + 1, c + 1, a, c + 1, c);
        }
      }
    }
  }
  return data;
}
