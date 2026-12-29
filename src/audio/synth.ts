/** Building blocks for all synthesized sounds. */

export interface Shape {
  /** Frequency in Hz at the start and end. */
  from: number;
  to: number;
  /** Seconds. */
  duration: number;
  volume: number;
}

const SILENT = 0.0001;
const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();

export function noiseSource(context: BaseAudioContext): AudioBufferSourceNode {
  let buffer = noiseBuffers.get(context);
  if (!buffer) {
    buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    noiseBuffers.set(context, buffer);
  }
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  return source;
}

/** Quick start, smooth fade. */
function envelope(context: BaseAudioContext, at: number, { duration, volume }: Shape): GainNode {
  const gain = context.createGain();
  gain.gain.setValueAtTime(SILENT, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + Math.min(0.01, duration / 4));
  gain.gain.exponentialRampToValueAtTime(SILENT, at + duration);
  return gain;
}

function sweep(param: AudioParam, at: number, { from, to, duration }: Shape): void {
  param.setValueAtTime(from, at);
  param.exponentialRampToValueAtTime(to, at + duration);
}

export function tone(context: BaseAudioContext, output: AudioNode, at: number, type: OscillatorType, shape: Shape): void {
  const oscillator = context.createOscillator();
  oscillator.type = type;
  sweep(oscillator.frequency, at, shape);
  oscillator.connect(envelope(context, at, shape)).connect(output);
  oscillator.start(at);
  oscillator.stop(at + shape.duration);
}

export function noise(context: BaseAudioContext, output: AudioNode, at: number, shape: Shape): void {
  const source = noiseSource(context);
  const filter = context.createBiquadFilter();
  filter.type = 'bandpass';
  sweep(filter.frequency, at, shape);
  source.connect(filter).connect(envelope(context, at, shape)).connect(output);
  // A random start keeps repeated sounds from being identical.
  source.start(at, Math.random() * 0.9);
  source.stop(at + shape.duration);
}
