import { clamp, type Triple } from '../utils/MathUtils';
import { ease, hop } from './easing';

/** Where a part of a model is, compared with its usual place. */
export interface PartMotion {
  /** Metres within the model. */
  offset: Triple;
  /** Euler angles in degrees. */
  turn: Triple;
  /** 1 is the usual size; 0 hides the part. */
  scale: number;
}

/** How a weapon is held during a refill, compared with its usual place. */
export interface ReloadMotion {
  /** Metres. Never negative, so that weapons do not poke into walls. */
  down: number;
  back: number;
  /** Degrees. A positive pitch raises the tip, a positive yaw turns it to the left. */
  pitch: number;
  yaw: number;
  roll: number;
  /** How far a slingshot is pulled, from 0 to 1. */
  pull?: number;
  /** By the names given in models/weapons.ts. Parts that are not listed stay in place. */
  parts: Readonly<Record<string, PartMotion>>;
  /** How far each tank has been refilled, from 0 to 1. Tanks that are not listed fill evenly. */
  filled: Readonly<Record<string, number>>;
}

export const PART_AT_REST: PartMotion = { offset: [0, 0, 0], turn: [0, 0, 0], scale: 1 };
export const AT_REST: ReloadMotion = { down: 0, back: 0, pitch: 0, yaw: 0, roll: 0, parts: {}, filled: {} };

/** Rises to 1 until `risen`, stays there, and falls back to 0 from `falling` on. */
function hold(progress: number, risen: number, falling: number): number {
  return ease(progress, 0, risen) * (1 - ease(progress, falling, 1));
}

/** Falls faster and faster from 1 to 0 between two moments. */
function drop(progress: number, from: number, to: number): number {
  return 1 - clamp((progress - from) / (to - from), 0, 1) ** 2;
}

/** Rises from 0 to 1 in equal, soft steps between two moments. */
function gulps(progress: number, from: number, to: number, count: number): number {
  const done = clamp((progress - from) / (to - from), 0, 1) * count;
  const whole = Math.floor(done);
  return (whole + ease(done - whole, 0, 1)) / count;
}

type Motion = (progress: number) => ReloadMotion;

const plain: Motion = (p) => {
  const amount = Math.min(1, Math.sin(Math.PI * p) * 2);
  return { ...AT_REST, down: 0.05 * amount, pitch: -25 * amount, roll: 3 * amount * Math.sin(p * 40) };
};

/** Moments at which the paint pots land. */
const POTS_LAND = [0.3, 0.52, 0.74];

/** Moment at which the new foam ball starts to fall into the pouch. */
export const BALL_FALLS = 0.15;
/** Moment at which the hand returns with a new balloon. */
export const BALLOON_FETCHED = 0.15;
/** Moments at which the spare balloons begin to swell. */
const BUNCH_SWELLS = [0.5, 0.66, 0.82];
/** Moments at which the spare balls land in their tube. */
const SPARES_LAND = [0.5, 0.6, 0.7, 0.8];
/** Moment at which the new rack of darts clicks into place. */
const RACK_LANDS = 0.6;
/** The tubes in the rack of the dart blaster. */
export const DART_TUBES = 4;

/** By model. The moments match the refill sounds in audio/sounds.ts. */
const MOTIONS: Record<string, Motion> = {
  /** The cap comes off, water glugs in, and the cap goes back on. */
  'water-gun': (p) => {
    const tipped = hold(p, 0.18, 0.84);
    const open = ease(p, 0.05, 0.2) * (1 - ease(p, 0.78, 0.92));
    // Rocks once with every glug.
    const glug = p > 0.2 && p < 0.8 ? Math.sin(((p - 0.2) / 0.1) * 2 * Math.PI) : 0;
    return {
      down: 0.03 * tipped + 0.002 * glug,
      back: 0.02 * tipped,
      pitch: 14 * tipped + 1.5 * glug,
      yaw: 0,
      roll: 10 * tipped,
      parts: { cap: { offset: [-0.09 * open, 0.07 * open, 0], turn: [0, 0, 50 * open], scale: 1 } },
      filled: { tank: gulps(p, 0.2, 0.8, 6) },
    };
  },

  /** The hand fetches a small new balloon, which swells up, and spare ones follow. */
  'water-balloon': (p) => {
    const away = ease(p, 0, 0.14) * (1 - ease(p, 0.16, 0.3));
    const filled = ease(p, 0.3, 0.86);
    const wobble = Math.sin(p * 70) * hop(p, 0.3, 1);
    return {
      ...AT_REST,
      down: 0.2 * away,
      roll: -20 * away + 2 * wobble,
      filled: Object.fromEntries(BUNCH_SWELLS.map((from, i) => [`bunch-${i + 1}`, ease(p, from, from + 0.1)])),
      parts: {
        balloon: { offset: [0, 0, 0], turn: [0, 0, 4 * wobble], scale: p < BALLOON_FETCHED ? 1 : 0.25 + 0.75 * filled + 0.02 * wobble },
      },
    };
  },

  /** A foam ball drops into the pouch and bounces, spare balls drop into the tube, then the band is tested. */
  slingshot: (p) => {
    const height = 0.3 * drop(p, BALL_FALLS, 0.4) + 0.07 * hop(p, 0.4, 0.6) + 0.025 * hop(p, 0.6, 0.7);
    const landed = hop(p, 0.4, 0.5) + 0.4 * hop(p, 0.6, 0.68);
    const tug = ease(p, 0.8, 0.87) * (1 - ease(p, 0.88, 0.95));
    const old = p < BALL_FALLS;
    const spares: Record<string, PartMotion> = {};
    const filled: Record<string, number> = {};
    SPARES_LAND.forEach((lands, i) => {
      const falls = lands - 0.12;
      spares[`spare-${i + 1}`] = { offset: [0, p < falls ? 0 : 0.3 * drop(p, falls, lands), 0], turn: [0, 0, 0], scale: 1 };
      filled[`spare-${i + 1}`] = p < falls ? 0 : 1;
    });
    return {
      ...AT_REST,
      down: 0.012 * landed + 0.02 * hold(p, 0.15, 0.7),
      pull: 0.35 * tug,
      pitch: 3 * tug,
      filled,
      parts: {
        ...spares,
        ball: { offset: [0, old ? 0 : height, 0], turn: [0, 0, 0], scale: old ? 1 - ease(p, 0, 0.12) : 1 },
      },
    };
  },

  /** Three new pots drop into the rack, one after another. */
  'paint-blaster': (p) => {
    const turned = hold(p, 0.18, 0.82);
    let jolt = 0;
    const parts: Record<string, PartMotion> = {};
    const filled: Record<string, number> = {};
    POTS_LAND.forEach((lands, i) => {
      jolt += hop(p, lands, lands + 0.1);
      const falls = lands - 0.14;
      const old = p < falls;
      filled[`pot-${i + 1}`] = old ? 0 : 1;
      parts[`pot-${i + 1}`] = {
        offset: [0, old ? 0 : 0.22 * drop(p, falls, lands), 0],
        turn: [0, 0, 0],
        scale: old ? 1 - ease(p, 0, 0.1) : 1,
      };
    });
    return {
      down: 0.035 * turned + 0.012 * jolt,
      back: 0.02 * turned,
      pitch: 6 * turned - 3 * jolt,
      yaw: 28 * turned,
      roll: 6 * turned,
      parts,
      filled,
    };
  },

  /** Shaken from side to side until the soap foams. */
  'bubble-gun': (p) => {
    const shaken = clamp((p - 0.08) / 0.54, 0, 1);
    const swing = Math.sin(shaken * 6 * Math.PI);
    const raised = hold(p, 0.12, 0.7);
    return {
      down: 0.03 * raised,
      back: 0.02 * raised,
      pitch: 8 * raised,
      yaw: 5 * swing,
      roll: 16 * swing,
      parts: { bottle: { offset: [0, 0.014 * Math.abs(swing), 0], turn: [0, 0, -7 * swing], scale: 1 } },
      filled: { bottle: shaken },
    };
  },

  /** The lid lifts, the launcher scoops up snow three times, and the pump packs it. */
  'snowball-launcher': (p) => {
    const lowered = hold(p, 0.12, 0.74);
    const open = ease(p, 0.04, 0.16) * (1 - ease(p, 0.68, 0.78));
    const scoop = hop(p, 0.16, 0.32) + hop(p, 0.34, 0.5) + hop(p, 0.52, 0.68);
    const pump = hop(p, 0.8, 0.88) + hop(p, 0.89, 0.97);
    return {
      down: 0.03 * lowered + 0.03 * scoop,
      back: 0.02 * lowered + 0.01 * pump,
      pitch: -12 * scoop + 2 * pump,
      yaw: 10 * lowered,
      roll: 0,
      parts: {
        lid: { offset: [0.05 * open, 0.07 * open, 0], turn: [0, 0, -40 * open], scale: 1 },
        pump: { offset: [0, 0, 0.06 * pump], turn: [0, 0, 0], scale: 1 },
      },
      filled: { hopper: gulps(p, 0.16, 0.68, 3) },
    };
  },

  /** The empty rack flies off, a full one drops in, and the bolt is pulled. */
  'foam-dart-blaster': (p) => {
    const turned = hold(p, 0.15, 0.7);
    const thrown = ease(p, 0.05, 0.28);
    const falls = 0.36;
    const old = p < falls;
    const jolt = hop(p, RACK_LANDS, RACK_LANDS + 0.1);
    const bolt = hop(p, 0.74, 0.94);
    return {
      down: 0.02 * turned + 0.012 * jolt,
      back: 0.015 * bolt,
      pitch: 4 * turned - 3 * jolt,
      yaw: 16 * turned,
      roll: -10 * turned,
      parts: {
        rack: {
          offset: old ? [-0.12 * thrown, 0.12 * thrown, 0] : [0, 0.24 * drop(p, falls, RACK_LANDS), 0],
          turn: [0, 0, old ? 60 * thrown : 0],
          scale: old ? 1 - ease(p, 0.15, 0.3) : 1,
        },
        bolt: { offset: [0, 0, 0.045 * bolt], turn: [0, 0, 0], scale: 1 },
      },
      filled: Object.fromEntries(Array.from({ length: DART_TUBES }, (_, i) => [`tube-${i + 1}`, old ? 0 : 1])),
    };
  },

  /** Paper is stuffed in while the mouth points up, then the crank winds the spring once around. */
  'confetti-cannon': (p) => {
    const raised = hold(p, 0.14, 0.72);
    const stuffed = hop(p, 0.16, 0.28) + hop(p, 0.29, 0.41) + hop(p, 0.42, 0.54);
    const wound = ease(p, 0.6, 0.92);
    return {
      down: 0.04 * raised + 0.018 * stuffed,
      back: 0.03 * raised,
      pitch: 24 * raised,
      yaw: 0,
      roll: 8 * raised + 2 * Math.sin(wound * 8 * Math.PI),
      // A full turn looks the same as none.
      parts: { crank: { offset: [0, 0, 0], turn: [wound < 1 ? 360 * wound : 0, 0, 0], scale: 1 } },
      filled: { drum: gulps(p, 0.16, 0.54, 3) },
    };
  },
};

/** `progress` goes from 0 to 1. Weapons without an entry of their own get a plain movement. */
export function reloadMotion(model: string, progress: number): ReloadMotion {
  return (MOTIONS[model] ?? plain)(progress);
}
