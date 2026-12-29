import { describe, expect, it } from 'vitest';
import { QualityWatch } from '../../src/settings/QualityWatch';

const play = (watch: QualityWatch, seconds: number, fps: number): void => {
  for (let i = 0; i < seconds * fps; i++) watch.frame(1 / fps);
};

describe('noticing a slow game', () => {
  it('suggests the next lower graphics after a while', () => {
    const watch = new QualityWatch();
    play(watch, 9, 15);
    expect(watch.suggestion('high')).toBeNull();
    play(watch, 9, 15);
    expect(watch.suggestion('high')).toBe('medium');
    expect(watch.suggestion('medium')).toBe('low');
    expect(watch.suggestion('low')).toBeNull();
    watch.reset();
    expect(watch.suggestion('high')).toBeNull();
  });

  it('ignores a fast game, short hiccups and hidden windows', () => {
    const watch = new QualityWatch();
    play(watch, 9, 15);
    play(watch, 9, 60);
    play(watch, 9, 15);
    for (let i = 0; i < 50; i++) watch.frame(3);
    expect(watch.suggestion('high')).toBeNull();
  });
});
