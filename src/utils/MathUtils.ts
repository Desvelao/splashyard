export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat extends Vec3 {
  w: number;
}

/** Plain tuple used in map and shape data. */
export type Triple = readonly [x: number, y: number, z: number];

export const DEG_TO_RAD = Math.PI / 180;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

/** Goes from 0 to 1, passing 1 slightly before it settles, like something springy. */
export function springy(t: number): number {
  const back = 1.7;
  const u = t - 1;
  return 1 + (back + 1) * u ** 3 + back * u ** 2;
}

export function copyVec(to: Vec3, from: Readonly<Vec3>): void {
  to.x = from.x;
  to.y = from.y;
  to.z = from.z;
}

/** Unit vector in the same direction; a zero vector stays zero. */
export function normalize({ x, y, z }: Vec3): Vec3 {
  const length = Math.hypot(x, y, z) || 1;
  return { x: x / length, y: y / length, z: z / length };
}

/** Turns a camera-space offset (-z is forward) into world space. Angles in degrees. */
export function rotateByView([x, y, z]: Triple, yaw: number, pitch: number): Vec3 {
  const [sinP, cosP] = [Math.sin(pitch * DEG_TO_RAD), Math.cos(pitch * DEG_TO_RAD)];
  const [sinY, cosY] = [Math.sin(yaw * DEG_TO_RAD), Math.cos(yaw * DEG_TO_RAD)];
  const level = y * sinP + z * cosP;
  return { x: x * cosY + level * sinY, y: y * cosP - z * sinP, z: level * cosY - x * sinY };
}

/** Euler angles in degrees, applied in X, Y, Z order (the same as PlayCanvas). */
export function quatFromEuler([ex, ey, ez]: Triple): Quat {
  const hx = (ex * DEG_TO_RAD) / 2;
  const hy = (ey * DEG_TO_RAD) / 2;
  const hz = (ez * DEG_TO_RAD) / 2;
  const [sx, cx] = [Math.sin(hx), Math.cos(hx)];
  const [sy, cy] = [Math.sin(hy), Math.cos(hy)];
  const [sz, cz] = [Math.sin(hz), Math.cos(hz)];
  return {
    x: sx * cy * cz - cx * sy * sz,
    y: cx * sy * cz + sx * cy * sz,
    z: cx * cy * sz - sx * sy * cz,
    w: cx * cy * cz + sx * sy * sz,
  };
}
