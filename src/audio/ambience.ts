import { noiseSource, tone } from './synth';

/** Sounds that go on all the time. Each returns what must be stopped at the end. */
type Loop = (context: BaseAudioContext, output: AudioNode) => AudioScheduledSourceNode[];
type Call = (context: BaseAudioContext, output: AudioNode, at: number) => void;

/** Filtered noise whose loudness rises and falls slowly. */
function waves(
  context: BaseAudioContext,
  output: AudioNode,
  { type, frequency, q, period, volume, depth }: {
    type: BiquadFilterType;
    frequency: number;
    q: number;
    /** Seconds from one wave to the next. */
    period: number;
    volume: number;
    /** 0 is steady, 1 fades to silence between waves. */
    depth: number;
  },
): AudioScheduledSourceNode[] {
  const source = noiseSource(context);
  const filter = context.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = frequency;
  filter.Q.value = q;
  const gain = context.createGain();
  gain.gain.value = volume * (1 - depth / 2);
  const swell = context.createOscillator();
  swell.frequency.value = 1 / period;
  const amount = context.createGain();
  amount.gain.value = (volume * depth) / 2;
  swell.connect(amount).connect(gain.gain);
  source.connect(filter).connect(gain).connect(output);
  source.start();
  swell.start();
  return [source, swell];
}

export const AMBIENT_LOOPS = {
  breeze: (context, output) => [
    ...waves(context, output, { type: 'lowpass', frequency: 420, q: 0.3, period: 9, volume: 0.35, depth: 0.7 }),
    ...waves(context, output, { type: 'bandpass', frequency: 2600, q: 0.5, period: 6.3, volume: 0.05, depth: 0.9 }),
  ],
  /** Water lapping at the edge of a pool. */
  water: (context, output) => [
    ...waves(context, output, { type: 'bandpass', frequency: 620, q: 1.1, period: 2.3, volume: 0.5, depth: 0.9 }),
    ...waves(context, output, { type: 'bandpass', frequency: 1350, q: 2.5, period: 1.7, volume: 0.25, depth: 1 }),
  ],
  /** Many drops falling on a wet floor. */
  fountain: (context, output) => [
    ...waves(context, output, { type: 'highpass', frequency: 1900, q: 0.4, period: 3.1, volume: 0.1, depth: 0.35 }),
    ...waves(context, output, { type: 'bandpass', frequency: 950, q: 0.8, period: 1.9, volume: 0.3, depth: 0.5 }),
  ],
  /** The air in a big room. */
  shop: (context, output) => [
    ...waves(context, output, { type: 'lowpass', frequency: 240, q: 0.3, period: 11, volume: 0.35, depth: 0.3 }),
  ],
  /** Machines far away in a space station. */
  station: (context, output) => [
    ...waves(context, output, { type: 'lowpass', frequency: 170, q: 1.2, period: 13, volume: 0.4, depth: 0.35 }),
    ...waves(context, output, { type: 'bandpass', frequency: 520, q: 4, period: 7.5, volume: 0.05, depth: 0.9 }),
  ],
  crickets: (context, output) => {
    const chirp = context.createOscillator();
    chirp.frequency.value = 4300;
    const gain = context.createGain();
    gain.gain.value = 0;
    const flutter = context.createOscillator();
    flutter.type = 'square';
    flutter.frequency.value = 17;
    const amount = context.createGain();
    amount.gain.value = 0.03;
    flutter.connect(amount).connect(gain.gain);
    chirp.connect(gain).connect(output);
    chirp.start();
    flutter.start();
    return [chirp, flutter];
  },
} satisfies Record<string, Loop>;

const chance = (min: number, max: number): number => min + Math.random() * (max - min);

export const AMBIENT_CALLS = {
  /** A few quick whistles, different every time. */
  songbird: (context, output, at) => {
    const base = chance(2200, 3200);
    const notes = Math.round(chance(3, 6));
    for (let i = 0; i < notes; i++) {
      const from = base * chance(0.85, 1.2);
      const shape = { from, to: from * chance(0.8, 1.35), duration: chance(0.07, 0.14), volume: 0.25 };
      tone(context, output, at + i * 0.16, 'sine', shape);
    }
  },
  cuckoo: (context, output, at) => {
    tone(context, output, at, 'sine', { from: 790, to: 770, duration: 0.24, volume: 0.22 });
    tone(context, output, at + 0.34, 'sine', { from: 625, to: 605, duration: 0.34, volume: 0.22 });
  },
  chime: (context, output, at) => {
    const notes = [1047, 1175, 1319, 1568, 1760];
    for (let i = 0; i < 4; i++) {
      const from = notes[Math.floor(Math.random() * notes.length)]!;
      tone(context, output, at + i * chance(0.18, 0.4), 'sine', { from, to: from, duration: 1.4, volume: 0.09 });
    }
  },
  /** A swing that needs some oil. */
  squeak: (context, output, at) => {
    tone(context, output, at, 'triangle', { from: 900, to: 1250, duration: 0.22, volume: 0.05 });
    tone(context, output, at + 0.75, 'triangle', { from: 1150, to: 820, duration: 0.26, volume: 0.05 });
  },
  /** The bell of a shop till. */
  till: (context, output, at) => {
    tone(context, output, at, 'sine', { from: 2093, to: 2093, duration: 0.5, volume: 0.12 });
    tone(context, output, at + 0.11, 'sine', { from: 2637, to: 2637, duration: 1.1, volume: 0.12 });
  },
  /** A toy is wound up, with one click after the other. */
  windUp: (context, output, at) => {
    const clicks = Math.round(chance(6, 11));
    for (let i = 0; i < clicks; i++) {
      const from = 480 + i * 35;
      tone(context, output, at + i * 0.085, 'triangle', { from, to: from * 0.6, duration: 0.04, volume: 0.16 });
    }
  },
} satisfies Record<string, Call>;

export type AmbientLoop = keyof typeof AMBIENT_LOOPS;
export type AmbientCall = keyof typeof AMBIENT_CALLS;

/** What a place sounds like. Part of the map data. */
export interface AmbienceConfig {
  loops: ReadonlyArray<{
    sound: AmbientLoop;
    volume: number;
    /** Comes from this place (x and z) and fades with distance. */
    at?: readonly [x: number, z: number];
    /** Metres at which it cannot be heard any more. */
    range?: number;
  }>;
  calls: ReadonlyArray<{
    sound: AmbientCall;
    volume: number;
    /** Shortest and longest pause in seconds. */
    pause: readonly [min: number, max: number];
  }>;
}

/** Plays the ambience of one map. */
export class Ambience {
  private readonly loops: ReadonlyArray<{
    config: AmbienceConfig['loops'][number];
    gain: GainNode;
    sources: AudioScheduledSourceNode[];
  }>;
  private readonly waits: number[];

  constructor(
    private readonly context: BaseAudioContext,
    private readonly output: AudioNode,
    private readonly config: AmbienceConfig,
  ) {
    this.loops = config.loops.map((loop) => {
      const gain = context.createGain();
      gain.gain.value = 0;
      gain.connect(output);
      return { config: loop, gain, sources: AMBIENT_LOOPS[loop.sound](context, gain) };
    });
    this.waits = config.calls.map(({ pause: [min, max] }) => chance(min / 2, max / 2));
  }

  update(listener: { x: number; z: number }, dt: number): void {
    const now = this.context.currentTime;
    for (const { config, gain } of this.loops) {
      const { at, range = 12, volume } = config;
      const distance = at ? Math.hypot(at[0] - listener.x, at[1] - listener.z) : 0;
      gain.gain.setTargetAtTime(volume * Math.max(0, 1 - distance / range), now, 0.3);
    }
    this.config.calls.forEach(({ sound, volume, pause: [min, max] }, i) => {
      this.waits[i]! -= dt;
      if (this.waits[i]! > 0) return;
      this.waits[i] = chance(min, max);
      const gain = this.context.createGain();
      gain.gain.value = volume;
      gain.connect(this.output);
      AMBIENT_CALLS[sound](this.context, gain, now);
    });
  }

  stop(): void {
    for (const { sources, gain } of this.loops) {
      for (const source of sources) source.stop();
      gain.disconnect();
    }
  }
}
