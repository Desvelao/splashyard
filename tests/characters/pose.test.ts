import { describe, expect, it } from 'vitest';
import { poseCharacter, type Mood, type Pose } from '../../src/characters/pose';
import { ViewMotion } from '../../src/player/ViewMotion';

const numbers = (pose: Pose): number[] => Object.values(pose).flat();

describe('character animation', () => {
  it.each([
    ['standing', 0, 'normal', false],
    ['walking', 2.6, 'normal', true],
    ['cheering', 0, 'cheer', false],
    ['waving', 0, 'wave', false],
  ] as const)('is smooth while %s', (_name, speed, mood: Mood, armed) => {
    const fps = 120;
    let last = numbers(poseCharacter({ time: 0, walked: 0, speed, mood, armed }));
    for (let i = 1; i < fps * 10; i++) {
      const time = i / fps;
      const next = numbers(poseCharacter({ time, walked: time * speed, speed, mood, armed }));
      next.forEach((value, j) => {
        expect(Number.isFinite(value)).toBe(true);
        // No joint jumps: less than 5 degrees in 8 milliseconds.
        expect(Math.abs(value - last[j]!)).toBeLessThan(5);
      });
      last = next;
    }
  });

  it('moves the legs in turn, and faster with more speed', () => {
    const pose = poseCharacter({ time: 0, walked: 0.3, speed: 2.6, mood: 'normal', armed: false });
    expect(pose.legs[0]).toBeCloseTo(-pose.legs[1]);
    expect(Math.abs(pose.legs[0])).toBeGreaterThan(10);
    expect(poseCharacter({ time: 0, walked: 0.3, speed: 0, mood: 'normal', armed: false }).legs[0]).toBeCloseTo(0);
  });
});

describe('ViewMotion', () => {
  const still = { height: 0, grounded: true, speed: 0, verticalSpeed: 0, yaw: 0, pitch: 0 };
  const run = (motion: ViewMotion, input: typeof still, seconds: number, lively = true): number[] => {
    const offsets: number[] = [];
    for (let i = 0; i < seconds * 60; i++) {
      motion.update(input, lively, 1 / 60);
      offsets.push(motion.eyeOffset);
    }
    return offsets;
  };

  it('softens a step up, and settles', () => {
    const motion = new ViewMotion();
    run(motion, still, 0.1);
    motion.update({ ...still, height: 0.25 }, true, 1 / 60);
    // The camera is still near its old height.
    expect(motion.eyeOffset).toBeLessThan(-0.15);
    run(motion, { ...still, height: 0.25 }, 1);
    expect(Math.abs(motion.eyeOffset)).toBeLessThan(0.005);
  });

  it('bobs while walking, but not when it is turned off', () => {
    const walking = { ...still, speed: 5 };
    expect(Math.max(...run(new ViewMotion(), walking, 2))).toBeGreaterThan(0.01);
    expect(Math.max(...run(new ViewMotion(), walking, 2, false).map(Math.abs))).toBe(0);
  });

  it('dips after a landing', () => {
    const motion = new ViewMotion();
    run(motion, { ...still, grounded: false, verticalSpeed: -8 }, 0.1);
    motion.update(still, true, 1 / 60);
    expect(motion.eyeOffset).toBeLessThan(-0.05);
  });

  it('does not swing around when the angle passes 180 degrees', () => {
    const motion = new ViewMotion();
    motion.update({ ...still, yaw: 179.5 }, true, 1 / 60);
    motion.update({ ...still, yaw: -179.5 }, true, 1 / 60);
    expect(Math.abs(motion.swayYaw)).toBeLessThan(1);
  });
});
