import { beforeEach, describe, expect, it } from 'vitest';
import { TriggerLatch } from '../../src/input/TriggerLatch';
import type { FiringMode } from '../../src/weapons/WeaponConfig';
import { IDLE } from '../helpers';

describe('pressing once instead of holding', () => {
  let latch: TriggerLatch;
  /** One character for each step: x is held, - is not. */
  const play = (presses: string, firing: FiringMode['type'], slot = 0): string =>
    [...presses].map((held) => (latch.apply({ ...IDLE, trigger: held === 'x' }, slot, firing).trigger ? 'x' : '-')).join('');

  beforeEach(() => {
    latch = new TriggerLatch();
  });

  it('starts and stops a spray', () => {
    expect(play('-x---xx--x', 'auto')).toBe('-xxxx----x');
  });

  it('pulls back the slingshot, and shoots with the next press', () => {
    expect(play('x---x---', 'charge')).toBe('xxxx----');
  });

  it('changes nothing for single shots', () => {
    expect(play('x-x-xx-', 'single')).toBe('x-x-xx-');
  });

  it('stops when the weapon changes', () => {
    play('x-', 'auto');
    expect(latch.apply({ ...IDLE, cycle: 1 }, 0, 'auto').trigger).toBe(false);
    expect(play('--x-', 'charge', 1)).toBe('--xx');
    expect(latch.apply({ ...IDLE, select: 1 }, 1, 'charge').trigger, 'the same weapon again').toBe(true);
    // The game server has corrected the weapon.
    expect(play('--', 'auto', 2)).toBe('--');
  });

  it('does not take a held press along to the next weapon', () => {
    play('xx', 'single');
    expect(latch.apply({ ...IDLE, trigger: true, select: 3 }, 0, 'single').trigger).toBe(false);
    expect(play('xx-x', 'auto', 3)).toBe('---x');
  });

  it('can be cleared, also while the button is held', () => {
    play('x', 'auto');
    latch.clear();
    expect(play('x--x', 'auto')).toBe('---x');
  });
});
