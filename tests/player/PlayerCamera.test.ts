import { describe, expect, it } from 'vitest';
import { MAX_PITCH, PlayerCamera } from '../../src/player/PlayerCamera';

describe('PlayerCamera', () => {
  it('turns right and looks down with the mouse', () => {
    const camera = new PlayerCamera(0.1);
    camera.look(100, 50);
    expect(camera.yaw).toBeCloseTo(-10);
    expect(camera.pitch).toBeCloseTo(-5);
  });

  it('limits pitch in both directions', () => {
    const camera = new PlayerCamera(0.1);
    camera.look(0, -100_000);
    expect(camera.pitch).toBe(MAX_PITCH);
    camera.look(0, 100_000);
    expect(camera.pitch).toBe(-MAX_PITCH);
  });
});
