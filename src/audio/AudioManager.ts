import { Ambience, type AmbienceConfig } from './ambience';
import { createSpray, SOUNDS, type SoundName } from './sounds';

const MASTER_VOLUME = 0.6;
const SPRAY_VOLUME = 0.18;
/** Ambience is quieter while a menu is open. */
const MENU_AMBIENCE = 0.5;
/** Seconds between two starts of the same sound, so that rapid hits do not pile up. */
const MIN_GAP = 0.06;
/** Unless it is this much louder than the one before, so that a sound close by is not lost behind a far one. */
const MUCH_LOUDER = 2;

/** Ends a sound that never started. */
const SILENCE = (): void => {};

export interface Volumes {
  muted: boolean;
  /** From 0 to 1. */
  effectsVolume: number;
  ambienceVolume: number;
}

interface Output {
  context: AudioContext;
  master: GainNode;
  effects: GainNode;
  ambience: GainNode;
  spray: GainNode;
}

export class AudioManager {
  private output?: Output;
  private volumes: Volumes = { muted: false, effectsVolume: 1, ambienceVolume: 1 };
  private spraying = false;
  private inMatch = false;
  private ambienceConfig: AmbienceConfig | null = null;
  private ambience: Ambience | null = null;
  private readonly lastPlayed = new Map<SoundName, { at: number; volume: number }>();

  /** Browsers only allow sound after a click, so call this from a click handler. */
  unlock(): void {
    if (!this.output) {
      const context = new AudioContext();
      const [master, effects, ambience] = [context.createGain(), context.createGain(), context.createGain()];
      for (const bus of [effects, ambience]) bus.connect(master);
      // Evens out many sounds playing at once.
      master.connect(context.createDynamicsCompressor()).connect(context.destination);
      for (const { gain } of [master, effects, ambience]) gain.value = 0;
      this.output = { context, master, effects, ambience, spray: createSpray(context, effects) };
      this.applyVolumes();
      this.startAmbience();
      document.addEventListener('visibilitychange', () => this.onVisibility());
    }
    void this.output.context.resume();
  }

  /**
   * A hidden page is not drawn, so `update` does not run, and the loops would go on as they were.
   * Nobody should hear a game that they cannot see.
   */
  private onVisibility(): void {
    const { context, spray } = this.output!;
    if (!document.hidden) {
      void context.resume();
      return;
    }
    this.spraying = false;
    spray.gain.cancelScheduledValues(context.currentTime);
    spray.gain.value = 0;
    void context.suspend();
  }

  setVolumes(volumes: Volumes): void {
    this.volumes = volumes;
    this.applyVolumes();
  }

  /** The sounds of a map. They start as soon as the browser allows sound. */
  setAmbience(config: AmbienceConfig): void {
    this.ambienceConfig = config;
    this.startAmbience();
  }

  /** `pan` goes from -1, left, to 1, right. Returns a function that ends the sound early. */
  play(name: SoundName, { volume = 1, pitch = 1, pan = 0 } = {}): () => void {
    if (!this.output || this.volumes.muted) return SILENCE;
    const { context, effects } = this.output;
    const now = context.currentTime;
    const last = this.lastPlayed.get(name);
    if (last && now - last.at < MIN_GAP && volume <= last.volume * MUCH_LOUDER) return SILENCE;
    this.lastPlayed.set(name, { at: now, volume });

    const gain = context.createGain();
    gain.gain.value = volume;
    if (pan === 0) gain.connect(effects);
    else {
      const panner = context.createStereoPanner();
      panner.pan.value = pan;
      gain.connect(panner).connect(effects);
    }
    SOUNDS[name](context, gain, now, pitch);
    return () => void gain.gain.setTargetAtTime(0, context.currentTime, 0.03);
  }

  /** Call every frame. */
  update(listener: { x: number; z: number }, state: { inMatch: boolean; spraying: boolean }, dt: number): void {
    if (!this.output) return;
    this.ambience?.update(listener, dt);
    if (state.inMatch !== this.inMatch) {
      this.inMatch = state.inMatch;
      this.applyVolumes();
    }
    if (state.spraying !== this.spraying) {
      this.spraying = state.spraying;
      const { context, spray } = this.output;
      spray.gain.setTargetAtTime(state.spraying ? SPRAY_VOLUME : 0, context.currentTime, 0.03);
    }
  }

  private startAmbience(): void {
    this.ambience?.stop();
    this.ambience = null;
    if (!this.output || !this.ambienceConfig) return;
    this.ambience = new Ambience(this.output.context, this.output.ambience, this.ambienceConfig);
  }

  private applyVolumes(): void {
    if (!this.output) return;
    const { context, master, effects, ambience } = this.output;
    const { muted, effectsVolume, ambienceVolume } = this.volumes;
    const set = ({ gain }: GainNode, value: number, seconds: number): void => {
      gain.setTargetAtTime(value, context.currentTime, seconds);
    };
    set(master, muted ? 0 : MASTER_VOLUME, 0.01);
    set(effects, effectsVolume, 0.01);
    set(ambience, ambienceVolume * (this.inMatch ? 1 : MENU_AMBIENCE), 0.3);
  }
}
