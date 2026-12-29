import { describe, expect, it } from 'vitest';
import { PaintMarks } from '../../src/effects/PaintMarks';

const up = { x: 0, y: 1, z: 0 };

describe('paint spots', () => {
  it('take the place of the oldest one when there is no room', () => {
    const marks = new PaintMarks();
    const add = (x: number) => marks.add({ x, y: 0, z: 0 }, up, 'toyRed', 0.2, 14);
    for (let i = 0; i < 60; i++) {
      add(i);
      marks.step(0.1);
    }
    add(100);
    add(101);
    const places = marks.active.map(({ position }) => position.x);
    expect(places).toHaveLength(60);
    expect(places).toEqual(expect.arrayContaining([2, 59, 100, 101]));
    expect(places).not.toContain(0);
    expect(places).not.toContain(1);
  });
});
