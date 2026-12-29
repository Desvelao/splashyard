import { clamp } from '../utils/MathUtils';

/** Goes smoothly from 0 to 1 while `progress` goes from `from` to `to`. */
export function ease(progress: number, from: number, to: number): number {
  const t = clamp((progress - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}

/** A hop from 0 up to 1 and back between two moments. */
export function hop(progress: number, from: number, to: number): number {
  return Math.sin(Math.PI * clamp((progress - from) / (to - from), 0, 1));
}
