/** Every sound is synthesized, so there are no audio files to load or license. */

import { noise, noiseSource, tone } from './synth';

type Synth = (context: BaseAudioContext, output: AudioNode, at: number, pitch: number) => void;

export const SOUNDS = {
  /** Water landing on something. */
  splash: (context, output, at, pitch) => {
    noise(context, output, at, { from: 1800 * pitch, to: 500 * pitch, duration: 0.09, volume: 0.35 });
  },
  /** Water hitting a target; the pitch rises as it gets wetter. */
  bloop: (context, output, at, pitch) => {
    tone(context, output, at, 'sine', { from: 320 * pitch, to: 520 * pitch, duration: 0.09, volume: 0.35 });
  },
  pop: (context, output, at) => {
    noise(context, output, at, { from: 2500, to: 300, duration: 0.14, volume: 1 });
    tone(context, output, at, 'triangle', { from: 700, to: 90, duration: 0.13, volume: 0.5 });
  },
  quack: (context, output, at) => {
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1100;
    filter.Q.value = 2;
    filter.connect(output);
    tone(context, filter, at, 'sawtooth', { from: 430, to: 250, duration: 0.16, volume: 0.9 });
    tone(context, filter, at + 0.17, 'sawtooth', { from: 390, to: 210, duration: 0.2, volume: 0.8 });
  },
  /** Points awarded. */
  chime: (context, output, at) => {
    tone(context, output, at + 0.06, 'triangle', { from: 784, to: 784, duration: 0.14, volume: 0.3 });
    tone(context, output, at + 0.15, 'triangle', { from: 1175, to: 1175, duration: 0.28, volume: 0.3 });
  },
  // The refills follow the movements in weapons/reloadMotion.ts.
  /** Water glugs into the tank, then the cap clicks shut. */
  refillWater: (context, output, at) => {
    for (let i = 0; i < 6; i++) {
      const from = 200 + i * 55;
      tone(context, output, at + 0.28 + i * 0.14, 'sine', { from, to: from * 1.5, duration: 0.11, volume: 0.3 });
    }
    noise(context, output, at + 1.28, { from: 3000, to: 1800, duration: 0.03, volume: 0.5 });
    tone(context, output, at + 1.28, 'triangle', { from: 900, to: 600, duration: 0.05, volume: 0.3 });
  },
  /** A tap fills a balloon, higher and higher, then a squeaky knot. */
  refillBalloon: (context, output, at) => {
    // The spare ones follow with little pops.
    [1, 1.32, 1.64].forEach((delay, i) => {
      tone(context, output, at + delay, 'sine', { from: 380 + i * 60, to: 620 + i * 60, duration: 0.06, volume: 0.14 });
    });
    noise(context, output, at + 0.6, { from: 500, to: 2400, duration: 1.15, volume: 0.6 });
    tone(context, output, at + 0.6, 'sine', { from: 150, to: 480, duration: 1.1, volume: 0.15 });
    tone(context, output, at + 1.72, 'triangle', { from: 700, to: 1300, duration: 0.1, volume: 0.22 });
    tone(context, output, at + 1.84, 'triangle', { from: 1000, to: 1700, duration: 0.08, volume: 0.22 });
  },
  /** A foam ball bounces in the pouch, then the band is tested. */
  refillSlingshot: (context, output, at) => {
    [0.48, 0.72, 0.84].forEach((delay, i) => {
      const volume = 0.45 / (i + 1);
      tone(context, output, at + delay, 'sine', { from: 520 + i * 60, to: 300, duration: 0.07, volume });
      noise(context, output, at + delay, { from: 1200, to: 700, duration: 0.03, volume });
    });
    // Spare balls land in the tube.
    [0.6, 0.72, 0.84, 0.96].forEach((delay, i) => {
      tone(context, output, at + delay, 'sine', { from: 700 + i * 90, to: 520, duration: 0.04, volume: 0.16 });
    });
    tone(context, output, at + 1.02, 'triangle', { from: 240, to: 170, duration: 0.16, volume: 0.35 });
  },
  /** Three paint pots drop into their rack. */
  refillPaint: (context, output, at) => {
    [0.54, 0.936, 1.332].forEach((delay, i) => {
      const pitch = 1 + i * 0.25;
      tone(context, output, at + delay, 'sine', { from: 380 * pitch, to: 130 * pitch, duration: 0.12, volume: 0.45 });
      noise(context, output, at + delay + 0.07, { from: 1900 * pitch, to: 900 * pitch, duration: 0.05, volume: 0.6 });
    });
  },
  /** The soap is shaken until it foams. */
  refillBubbles: (context, output, at) => {
    for (let i = 0; i < 6; i++) {
      const [from, to] = i % 2 === 0 ? [2200, 3600] : [3600, 2200];
      noise(context, output, at + 0.13 + i * 0.144, { from, to, duration: 0.12, volume: 0.4 });
    }
    for (let i = 0; i < 6; i++) {
      const from = 520 + i * 90 + (i % 2) * 160;
      tone(context, output, at + 1.02 + i * 0.075, 'sine', { from, to: from * 1.5, duration: 0.07, volume: 0.2 });
    }
  },
  /** Three scoops of snow, then the pump packs it. */
  refillSnow: (context, output, at) => {
    [0.27, 0.58, 0.88].forEach((delay, i) => {
      const pitch = 1 + i * 0.12;
      noise(context, output, at + delay, { from: 700 * pitch, to: 1900 * pitch, duration: 0.1, volume: 0.5 });
      noise(context, output, at + delay + 0.09, { from: 1500 * pitch, to: 600 * pitch, duration: 0.13, volume: 0.6 });
    });
    [1.38, 1.53].forEach((delay) => {
      noise(context, output, at + delay, { from: 900, to: 420, duration: 0.09, volume: 0.6 });
      tone(context, output, at + delay, 'triangle', { from: 260, to: 170, duration: 0.09, volume: 0.35 });
    });
  },
  /** The rack flies off, a new one clicks in, and the bolt is pulled. */
  refillDarts: (context, output, at) => {
    noise(context, output, at + 0.08, { from: 900, to: 2600, duration: 0.14, volume: 0.4 });
    noise(context, output, at + 0.78, { from: 3400, to: 1700, duration: 0.04, volume: 0.6 });
    tone(context, output, at + 0.78, 'triangle', { from: 620, to: 380, duration: 0.07, volume: 0.4 });
    tone(context, output, at + 0.98, 'triangle', { from: 420, to: 640, duration: 0.06, volume: 0.3 });
    tone(context, output, at + 1.12, 'triangle', { from: 760, to: 480, duration: 0.07, volume: 0.35 });
    noise(context, output, at + 1.12, { from: 3000, to: 1500, duration: 0.03, volume: 0.5 });
  },
  /** Paper rustles three times, then the crank ticks around. */
  refillConfetti: (context, output, at) => {
    [0.3, 0.53, 0.77].forEach((delay) => {
      for (let i = 0; i < 3; i++) {
        noise(context, output, at + delay + i * 0.055, { from: 4200 + i * 500, to: 3200, duration: 0.045, volume: 0.35 });
      }
    });
    for (let i = 0; i < 6; i++) {
      const from = 700 + i * 80;
      tone(context, output, at + 1.12 + i * 0.09, 'triangle', { from, to: from * 0.8, duration: 0.04, volume: 0.3 });
    }
  },
  /** The snowball launcher. */
  puff: (context, output, at) => {
    noise(context, output, at, { from: 800, to: 260, duration: 0.14, volume: 0.8 });
    tone(context, output, at, 'sine', { from: 230, to: 110, duration: 0.12, volume: 0.35 });
  },
  snowCrunch: (context, output, at, pitch) => {
    noise(context, output, at, { from: 1500 * pitch, to: 700 * pitch, duration: 0.06, volume: 0.7 });
    noise(context, output, at + 0.05, { from: 1100 * pitch, to: 380 * pitch, duration: 0.12, volume: 0.6 });
  },
  dartShot: (context, output, at) => {
    tone(context, output, at, 'triangle', { from: 760, to: 300, duration: 0.09, volume: 0.35 });
    noise(context, output, at, { from: 2400, to: 900, duration: 0.05, volume: 0.4 });
  },
  dartTap: (context, output, at, pitch) => {
    tone(context, output, at, 'sine', { from: 520 * pitch, to: 260 * pitch, duration: 0.06, volume: 0.4 });
  },
  /** The confetti cannon. */
  partyPop: (context, output, at) => {
    noise(context, output, at, { from: 1300, to: 260, duration: 0.12, volume: 0.9 });
    tone(context, output, at, 'triangle', { from: 300, to: 640, duration: 0.12, volume: 0.3 });
  },
  /** A soft pop, then paper flutters down. */
  confettiBurst: (context, output, at, pitch) => {
    noise(context, output, at, { from: 2200 * pitch, to: 500 * pitch, duration: 0.1, volume: 0.8 });
    for (let i = 0; i < 5; i++) {
      noise(context, output, at + 0.09 + i * 0.06, { from: 4600 * pitch, to: 3600 * pitch, duration: 0.05, volume: 0.3 - i * 0.04 });
    }
  },
  throw: (context, output, at) => {
    noise(context, output, at, { from: 500, to: 1600, duration: 0.16, volume: 0.6 });
  },
  bigSplash: (context, output, at) => {
    noise(context, output, at, { from: 1600, to: 220, duration: 0.45, volume: 1.2 });
    tone(context, output, at, 'sine', { from: 260, to: 70, duration: 0.22, volume: 0.4 });
  },
  twang: (context, output, at) => {
    tone(context, output, at, 'triangle', { from: 330, to: 150, duration: 0.2, volume: 0.45 });
    tone(context, output, at, 'sine', { from: 660, to: 300, duration: 0.1, volume: 0.2 });
  },
  thump: (context, output, at, pitch) => {
    tone(context, output, at, 'sine', { from: 210 * pitch, to: 90 * pitch, duration: 0.11, volume: 0.5 });
  },
  plop: (context, output, at) => {
    tone(context, output, at, 'sine', { from: 420, to: 140, duration: 0.09, volume: 0.4 });
  },
  splat: (context, output, at, pitch) => {
    noise(context, output, at, { from: 900 * pitch, to: 260 * pitch, duration: 0.14, volume: 0.8 });
  },
  blip: (context, output, at) => {
    const from = 500 + Math.random() * 400;
    tone(context, output, at, 'sine', { from, to: from * 1.5, duration: 0.07, volume: 0.18 });
  },
  bubblePop: (context, output, at, pitch) => {
    tone(context, output, at, 'sine', { from: 900 * pitch, to: 1500 * pitch, duration: 0.04, volume: 0.2 });
  },
  squirt: (context, output, at, pitch) => {
    noise(context, output, at, { from: 2600 * pitch, to: 1500 * pitch, duration: 0.07, volume: 0.4 });
  },
  /** A bot has seen the player. */
  hey: (context, output, at) => {
    tone(context, output, at, 'triangle', { from: 440, to: 620, duration: 0.12, volume: 0.6 });
    tone(context, output, at + 0.13, 'triangle', { from: 620, to: 880, duration: 0.16, volume: 0.6 });
  },
  /** A soaked bot leaves laughing. */
  giggle: (context, output, at) => {
    for (let i = 0; i < 5; i++) {
      const from = 900 - i * 60;
      tone(context, output, at + i * 0.1, 'triangle', { from, to: from * 0.75, duration: 0.08, volume: 0.35 });
    }
  },
  /** The player is hit. */
  drip: (context, output, at, pitch) => {
    tone(context, output, at, 'sine', { from: 700 * pitch, to: 260 * pitch, duration: 0.12, volume: 0.4 });
  },
  tick: (context, output, at) => {
    tone(context, output, at, 'triangle', { from: 988, to: 988, duration: 0.08, volume: 0.4 });
  },
  fanfare: (context, output, at) => {
    [523, 659, 784, 1047].forEach((from, i) => {
      const last = i === 3;
      tone(context, output, at + i * 0.14, 'triangle', { from, to: from, duration: last ? 0.7 : 0.16, volume: 0.4 });
    });
  },
  /** Good news about a flag or the golden duck. */
  itemTaken: (context, output, at) => {
    [659, 880].forEach((from, i) => tone(context, output, at + i * 0.09, 'triangle', { from, to: from, duration: 0.16, volume: 0.35 }));
  },
  /** Not so good news. */
  itemLost: (context, output, at) => {
    [587, 440].forEach((from, i) => tone(context, output, at + i * 0.12, 'triangle', { from, to: from, duration: 0.18, volume: 0.35 }));
  },
  flagScored: (context, output, at) => {
    [659, 784, 988, 1319].forEach((from, i) => {
      tone(context, output, at + i * 0.09, 'triangle', { from, to: from, duration: i === 3 ? 0.45 : 0.12, volume: 0.35 });
    });
  },
  /** A trampoline. */
  boing: (context, output, at) => {
    tone(context, output, at, 'sine', { from: 140, to: 520, duration: 0.35, volume: 0.45 });
    tone(context, output, at, 'triangle', { from: 280, to: 1040, duration: 0.25, volume: 0.15 });
  },
  /** One footstep. */
  step: (context, output, at, pitch) => {
    noise(context, output, at, { from: 420 * pitch, to: 160 * pitch, duration: 0.07, volume: 0.5 });
  },
  land: (context, output, at) => {
    noise(context, output, at, { from: 380, to: 110, duration: 0.13, volume: 1 });
  },
  /** A button in the menu. */
  click: (context, output, at) => {
    tone(context, output, at, 'triangle', { from: 660, to: 880, duration: 0.06, volume: 0.25 });
  },
  switch: (context, output, at) => {
    tone(context, output, at, 'triangle', { from: 520, to: 700, duration: 0.07, volume: 0.25 });
  },
  jump: (context, output, at) => {
    tone(context, output, at, 'sine', { from: 190, to: 420, duration: 0.16, volume: 0.25 });
  },
} satisfies Record<string, Synth>;

export type SoundName = keyof typeof SOUNDS;

/** A continuous hiss, silent until its gain is raised. */
export function createSpray(context: BaseAudioContext, output: AudioNode): GainNode {
  const source = noiseSource(context);
  const filter = context.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 3200;
  filter.Q.value = 0.7;
  const gain = context.createGain();
  gain.gain.value = 0;
  source.connect(filter).connect(gain).connect(output);
  source.start();
  return gain;
}
