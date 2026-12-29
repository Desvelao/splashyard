import { describe, expect, it, vi } from 'vitest';
import { Feedback } from '../../src/game/Feedback';

/** A player at the start who looks towards -z. Bots warn from `point`. */
function warnFrom(x: number, z: number) {
  const play = vi.fn();
  const player = { movement: { position: { x: 0, y: 0, z: 0 } }, camera: { yaw: 0 } };
  const services = { audio: { play }, hud: { showWarning: vi.fn() }, player: () => player } as unknown as ConstructorParameters<typeof Feedback>[0];
  (Feedback.prototype as unknown as { playAt(this: object, sound: string, point: object): void }).playAt.call(
    Object.assign(Object.create(Feedback.prototype), { services, audio: services.audio }),
    'hey',
    { x, y: 0, z },
  );
  return play.mock.calls[0]?.[1] as { volume: number; pan: number } | undefined;
}

describe('sounds in the world', () => {
  it('come from their side', () => {
    expect(warnFrom(10, 0)!.pan).toBeCloseTo(0.8);
    expect(warnFrom(-10, 0)!.pan).toBeCloseTo(-0.8);
    expect(warnFrom(0, -10)!.pan).toBeCloseTo(0);
    expect(warnFrom(0, 10)!.pan).toBeCloseTo(0);
    // Close by, with both ears.
    expect(warnFrom(0.3, 0)!.pan).toBeCloseTo(0.08);
  });

  it('are not made at all from too far away', () => {
    expect(warnFrom(30, 0)).toBeUndefined();
    expect(warnFrom(24, 0)).toBeUndefined();
    expect(warnFrom(20, 0)).toBeDefined();
  });
});
