import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Ambience, type AmbienceConfig } from '../../src/audio/ambience';
import { AudioManager } from '../../src/audio/AudioManager';
import { FakeContext, type Node } from './fakeAudio';

let context: FakeContext;
let page: EventTarget & { hidden: boolean };

beforeEach(() => {
  context = new FakeContext();
  page = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('document', page);
  vi.stubGlobal('AudioContext', function AudioContext() {
    return context;
  });
});
afterEach(() => void vi.unstubAllGlobals());

const hide = (hidden: boolean) => {
  page.hidden = hidden;
  page.dispatchEvent(new Event('visibilitychange'));
};
const unlocked = () => {
  const audio = new AudioManager();
  audio.unlock();
  return audio;
};
/** The gain that one play has made. */
const played = (audio: AudioManager, ...args: Parameters<AudioManager['play']>): Node | undefined => {
  const before = context.nodes.length;
  audio.play(...args);
  return context.nodes.slice(before).find(({ kind }) => kind === 'gain');
};

describe('sounds', () => {
  it('are silent until a click has allowed sound, and while muted', () => {
    const audio = new AudioManager();
    expect(played(audio, 'pop')).toBeUndefined();
    audio.unlock();
    audio.setVolumes({ muted: true, effectsVolume: 1, ambienceVolume: 1 });
    expect(played(audio, 'pop')).toBeUndefined();
  });

  it('do not pile up, but a much louder one gets through', () => {
    const audio = unlocked();
    expect(played(audio, 'pop', { volume: 0.1 })).toBeDefined();
    context.currentTime += 0.02;
    expect(played(audio, 'pop', { volume: 0.15 })).toBeUndefined();
    expect(played(audio, 'pop', { volume: 0.9 })).toBeDefined();
    expect(played(audio, 'pop', { volume: 0.9 })).toBeUndefined();
    context.currentTime += 0.07;
    expect(played(audio, 'pop', { volume: 0.1 })).toBeDefined();
  });

  it('come from a side only if asked to', () => {
    const audio = unlocked();
    played(audio, 'pop');
    expect(context.of('panner')).toEqual([]);
    context.currentTime += 1;
    const gain = played(audio, 'pop', { pan: -0.5 })!;
    expect(gain.targets[0]!.kind).toBe('panner');
    expect(gain.targets[0]!.pan.value).toBe(-0.5);
  });

  it('can be ended early', () => {
    const audio = unlocked();
    const before = context.nodes.length;
    const stop = audio.play('pop', { volume: 0.7 });
    const gain = context.nodes[before]!;
    expect(gain.gain.value).toBe(0.7);
    stop();
    expect(gain.gain.value).toBe(0);
  });

  it('have quieter ambience in menus', () => {
    const audio = unlocked();
    // The buses, in the order in which they are made.
    const [, , ambience] = context.of('gain');
    expect(ambience!.gain.value).toBe(0.5);
    audio.update({ x: 0, z: 0 }, { inMatch: true, spraying: false }, 0.02);
    expect(ambience!.gain.value).toBe(1);
  });

  it('stop while the page is hidden', () => {
    const audio = unlocked();
    const spray = context.of('gain')[3]!;
    audio.update({ x: 0, z: 0 }, { inMatch: true, spraying: true }, 0.02);
    expect(spray.gain.value).toBeGreaterThan(0);
    hide(true);
    expect([context.state, spray.gain.value]).toEqual(['suspended', 0]);
    hide(false);
    expect(context.state).toBe('running');
    audio.update({ x: 0, z: 0 }, { inMatch: true, spraying: true }, 0.02);
    expect(spray.gain.value).toBeGreaterThan(0);
  });
});

describe('the ambience of a map', () => {
  const config: AmbienceConfig = {
    loops: [{ sound: 'fountain', volume: 0.8, at: [0, 0], range: 10 }],
    calls: [{ sound: 'chime', volume: 0.4, pause: [2, 2] }],
  };
  const open = () => new Ambience(context as unknown as BaseAudioContext, context.destination as unknown as AudioNode, config);

  it('fades with the distance', () => {
    const ambience = open();
    const loop = context.of('gain')[0]!;
    for (const [x, volume] of [[0, 0.8], [5, 0.4], [20, 0]] as const) {
      ambience.update({ x, z: 0 }, 0.02);
      expect(loop.gain.value).toBeCloseTo(volume);
    }
  });

  it('pauses between calls', () => {
    const ambience = open();
    const count = () => context.nodes.length;
    let before = count();
    // The first one comes after half a pause or a little more.
    ambience.update({ x: 0, z: 0 }, 0.9);
    expect(count()).toBe(before);
    ambience.update({ x: 0, z: 0 }, 0.2);
    expect(count()).toBeGreaterThan(before);
    before = count();
    ambience.update({ x: 0, z: 0 }, 1.9);
    expect(count()).toBe(before);
    ambience.update({ x: 0, z: 0 }, 0.2);
    expect(count()).toBeGreaterThan(before);
  });

  it('ends with the map', () => {
    const audio = unlocked();
    // Without those of the spray, which stays.
    const earlier = context.nodes.length;
    audio.setAmbience(config);
    const sources = context.nodes.slice(earlier).filter(({ started }) => started);
    audio.setAmbience({ loops: [], calls: [] });
    expect(sources.length).toBeGreaterThan(0);
    expect(sources.every(({ stopped }) => stopped)).toBe(true);
  });
});
