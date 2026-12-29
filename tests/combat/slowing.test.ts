import { describe, expect, it } from 'vitest';
import { slowedBy, type Slowing } from '../../src/combat/slowing';

const NONE: Slowing = { factor: 1, left: 0 };
const hits = (...all: Array<[factor: number, seconds: number]>): Slowing =>
  all.reduce((now, [factor, seconds]) => slowedBy(now, factor, seconds), NONE);

describe('slowing', () => {
  it('stays when a weaker hit follows', () => {
    expect(hits([0.4, 2.5], [0.6, 1.5])).toEqual({ factor: 0.4, left: 2.5 });
  });

  it('gives way to a stronger hit', () => {
    expect(hits([0.6, 1.5], [0.4, 2.5])).toEqual({ factor: 0.4, left: 2.5 });
  });

  it('is renewed, never shortened, by an equal hit', () => {
    expect(hits([0.6, 1.5], [0.6, 2])).toEqual({ factor: 0.6, left: 2 });
    expect(hits([0.6, 2], [0.6, 1])).toEqual({ factor: 0.6, left: 2 });
  });

  it('counts anew once the former one is over', () => {
    expect(slowedBy({ factor: 0.4, left: 0 }, 0.7, 1)).toEqual({ factor: 0.7, left: 1 });
  });
});
