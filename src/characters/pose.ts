/** What a character is doing, for its animation. */
export type Mood = 'normal' | 'cheer' | 'wave';

export interface PoseInput {
  /** Seconds, running all the time. */
  time: number;
  /** Metres walked so far. */
  walked: number;
  /** Metres per second. */
  speed: number;
  mood: Mood;
  /** Both hands hold a weapon in front. */
  armed: boolean;
}

/** Joint angles in degrees and offsets in metres. */
export interface Pose {
  bodyLift: number;
  bodyLean: number;
  bodyRoll: number;
  /** Stretches the body up and down; 1 is normal. */
  squash: number;
  headTilt: number;
  headTurn: number;
  /** Swing of the left and right limbs; positive is forward. */
  legs: [number, number];
  arms: [number, number];
  /** How far the arms are lifted sideways. */
  armSpread: [number, number];
  /** How far the arms turn inwards, towards something held in front. */
  armTurn: number;
  /** Tail, cape or wings. */
  tail: number;
  /** 1 is open, 0 closed. */
  eyes: number;
}

/** Angle per metre, so that the feet do not slide. */
const STRIDE = 4.2;
const FULL_SPEED = 2.5;
const BLINK_EVERY = 3.7;
const BLINK_TIME = 0.16;
/** Arms reaching for a weapon. */
const ARMED_ANGLE = 74;

/** Calculates a pose. Everything changes gradually, so animation is smooth at any frame rate. */
export function poseCharacter({ time, walked, speed, mood, armed }: PoseInput): Pose {
  const effort = Math.min(1, speed / FULL_SPEED);
  const phase = walked * STRIDE;
  const step = Math.sin(phase) * effort;
  const breath = Math.sin(time * 2.2);

  const pose: Pose = {
    bodyLift: Math.abs(Math.cos(phase)) * 0.05 * effort,
    bodyLean: 7 * effort,
    bodyRoll: step * 4,
    squash: 1 + breath * 0.012,
    headTilt: breath * 1.5 - 4 * effort,
    headTurn: Math.sin(time * 0.7) * 8 * (1 - effort),
    legs: [step * 38, -step * 38],
    arms: armed ? [ARMED_ANGLE + step * 4, ARMED_ANGLE - step * 4] : [-step * 34, step * 34],
    armSpread: armed ? [0, 0] : [10 + breath * 2, 10 + breath * 2],
    armTurn: armed ? 38 : 0,
    tail: Math.sin(time * 3 + phase) * (10 + 10 * effort),
    eyes: blink(time),
  };

  if (mood === 'wave') {
    pose.arms[1] = 0;
    pose.armSpread[1] = 140 + Math.sin(time * 7) * 18;
    pose.headTilt += 3;
  } else if (mood === 'cheer') {
    // Two hops per second, with arms up.
    const hop = Math.abs(Math.sin(time * Math.PI * 1.6));
    pose.bodyLift += hop * 0.2;
    pose.squash += (hop - 0.5) * 0.12;
    pose.bodyRoll = Math.sin(time * Math.PI * 1.6) * 7;
    pose.arms = [0, 0];
    pose.armSpread = [150 + hop * 15, 150 + hop * 15];
    pose.legs = [hop * 14, -hop * 14];
  }
  return pose;
}

function blink(time: number): number {
  const sinceBlink = time % BLINK_EVERY;
  if (sinceBlink > BLINK_TIME) return 1;
  return Math.abs(1 - (sinceBlink / BLINK_TIME) * 2);
}
