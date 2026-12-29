import { clamp } from '../utils/MathUtils';

/** Where the slingshot's parts are within its model, in metres. The bands run from the fork to the pouch. */
export const SLING = { forkX: 0.09, forkZ: -0.2, pouchX: 0.035, pouchZ: 0.005, bandY: 0.083 };
/** How far the pouch moves at full pull. */
export const STRETCH = 0.16;
/** Seconds after a shot in which the next ball appears in the pouch. */
const NEXT_BALL = { from: 0.16, to: 0.3 };

/**
 * How far the pouch is pulled back: 1 is a full pull, 0 is at rest. After a
 * shot it snaps past its place, which gives negative values, and swings out.
 */
export function slingPull(charge: number, sinceShot: number, shotCharge: number): number {
  const swing = sinceShot < 0.6 ? shotCharge * Math.exp(-11 * sinceShot) * Math.cos(38 * sinceShot) : 0;
  return charge + swing;
}

/** Size of the ball in the pouch after a shot. */
export function nextBallSize(sinceShot: number): number {
  return clamp((sinceShot - NEXT_BALL.from) / (NEXT_BALL.to - NEXT_BALL.from), 0, 1);
}

export interface BandPose {
  /** The middle of the band. */
  x: number;
  z: number;
  /** Degrees around the vertical axis. */
  turn: number;
  length: number;
}

/** `side` is -1 for the left and 1 for the right band. */
export function bandPose(side: number, pull: number): BandPose {
  const { forkX, forkZ, pouchX, pouchZ } = SLING;
  const across = forkX - pouchX;
  const along = pouchZ + STRETCH * pull - forkZ;
  return {
    x: (side * (forkX + pouchX)) / 2,
    z: forkZ + along / 2,
    turn: (-side * Math.atan2(across, along) * 180) / Math.PI,
    length: Math.hypot(across, along),
  };
}

/** How many spare balls to show. The ball in the pouch is not one of them. */
export function spareBalls(ammo: number, capacity: number, places: number): number {
  return Math.ceil((Math.max(0, ammo - 1) * places) / capacity);
}
