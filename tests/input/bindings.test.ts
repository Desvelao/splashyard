import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KEYS, DEFAULT_PAD, isKeyCode, isPadCode, keyName, padButtonName, readBindings, rebind, type KeyAction,
} from '../../src/input/bindings';

const read = (data: unknown) => readBindings(data, DEFAULT_KEYS, isKeyCode);
const change = (bindings: typeof DEFAULT_KEYS, action: KeyAction, slot: number, code: string) => {
  const result = rebind(bindings, DEFAULT_KEYS, action, slot, code, isKeyCode);
  if (!('bindings' in result)) throw new Error(result.refusal);
  return result.bindings;
};

describe('bindings', () => {
  it('have valid defaults without duplicates', () => {
    for (const [defaults, isCode] of [[DEFAULT_KEYS, isKeyCode], [DEFAULT_PAD, isPadCode]] as const) {
      const codes = Object.values(defaults).flat();
      expect(new Set(codes).size).toBe(codes.length);
      expect(codes.every(isCode)).toBe(true);
    }
  });

  it('stay when new actions are added', () => {
    // Stored before the view could be turned with keys.
    const { lookLeft, lookRight, lookUp, lookDown, ...stored } = { ...DEFAULT_KEYS, jump: ['KeyJ'], reload: ['KeyL'] };
    expect([lookLeft, lookRight, lookUp, lookDown]).toEqual([[], [], [], []]);
    expect(read(stored)).toEqual({ ...DEFAULT_KEYS, jump: ['KeyJ'], reload: ['KeyL'] });
    // The arrow keys can be taken from walking.
    expect(change(DEFAULT_KEYS, 'lookLeft', 0, 'ArrowLeft')).toMatchObject({ lookLeft: ['ArrowLeft'], left: ['KeyA'] });
  });

  it('stay when new weapons are added, even if their keys are already used', () => {
    // Stored when there were five weapons.
    const { weapon6, weapon7, weapon8, ...stored } = { ...DEFAULT_KEYS, next: ['Digit6'], jump: ['KeyJ'] };
    expect([weapon6, weapon7, weapon8]).toEqual([['Digit6'], ['Digit7'], ['Digit8']]);
    const updated = read(stored);
    expect(updated).toEqual({ ...DEFAULT_KEYS, next: ['Digit6'], jump: ['KeyJ'], weapon6: [] });
    // And again after they have been saved like this.
    expect(read({ ...stored })).toEqual(updated);
  });

  it('are read one action at a time', () => {
    expect(read(null)).toEqual(DEFAULT_KEYS);
    expect(read('nonsense')).toEqual(DEFAULT_KEYS);
    expect(read({ jump: ['KeyJ', 7, 'Escape', 'KeyJ'] })).toEqual({ ...DEFAULT_KEYS, jump: ['KeyJ'] });
    expect(read({ jump: ['KeyJ', 'KeyK', 'KeyL'] }).jump).toEqual(['KeyJ', 'KeyK']);
    // A default that the player has used for something else is left out.
    expect(read({ jump: ['ArrowUp'] })).toEqual({ ...DEFAULT_KEYS, jump: ['ArrowUp'], forward: ['KeyW'] });
    // Nobody could reload.
    expect(read({ jump: ['KeyR'] })).toEqual(DEFAULT_KEYS);
    expect(read({ jump: [] })).toEqual(DEFAULT_KEYS);
  });

  it('take a free key', () => {
    expect(change(DEFAULT_KEYS, 'jump', 0, 'KeyJ').jump).toEqual(['KeyJ']);
    expect(change(DEFAULT_KEYS, 'jump', 1, 'KeyJ').jump).toEqual(['Space', 'KeyJ']);
    expect(change(DEFAULT_KEYS, 'next', 1, 'KeyE').next).toEqual(['KeyE']);
    expect(change(DEFAULT_KEYS, 'use', 0, 'Mouse2').use).toEqual(['Mouse2']);
  });

  it('swap a key that is already used', () => {
    expect(change(DEFAULT_KEYS, 'jump', 0, 'KeyR')).toMatchObject({ jump: ['KeyR'], reload: ['Space'] });
    expect(change(DEFAULT_KEYS, 'forward', 0, 'ArrowUp').forward).toEqual(['ArrowUp', 'KeyW']);
    expect(change(DEFAULT_KEYS, 'jump', 0, 'Space')).toEqual(DEFAULT_KEYS);
    expect(change(DEFAULT_KEYS, 'jump', 1, 'Space')).toEqual(DEFAULT_KEYS);
  });

  it('move a key to an empty field, but never the last one of something important', () => {
    expect(change(DEFAULT_KEYS, 'jump', 1, 'ArrowUp')).toMatchObject({ jump: ['Space', 'ArrowUp'], forward: ['KeyW'] });
    expect(rebind(DEFAULT_KEYS, DEFAULT_KEYS, 'jump', 1, 'KeyR', isKeyCode)).toEqual({ refusal: 'needed', by: 'reload' });
    const withNext = change(DEFAULT_KEYS, 'next', 0, 'KeyE');
    expect(change(withNext, 'jump', 1, 'KeyE')).toMatchObject({ jump: ['Space', 'KeyE'], next: [] });
  });

  it('leave the keys of the browser alone', () => {
    for (const code of ['Escape', 'Tab', 'ControlLeft', 'AltRight', 'MetaLeft', 'F5', 'F11', 'Mouse3', 'Pad1', '']) {
      expect(rebind(DEFAULT_KEYS, DEFAULT_KEYS, 'jump', 0, code, isKeyCode), code).toEqual({ refusal: 'reserved' });
    }
    expect(isKeyCode('KeyF')).toBe(true);
    expect(isPadCode('KeyF')).toBe(false);
  });

  it('have names', () => {
    expect(['KeyW', 'Digit3', 'Space', 'Numpad4', 'ArrowUp', 'PageUp'].map((code) => keyName(code))).toEqual(
      ['W', '3', 'Space', 'Num 4', '↑', 'Page Up'],
    );
    const french = new Map([['KeyW', 'z'], ['Digit1', '&']]);
    expect([keyName('KeyW', french), keyName('Digit1', french)]).toEqual(['Z', '1']);
    expect(padButtonName('Pad0')).toBe('A');
    expect(padButtonName('Pad0', 'DualSense Wireless Controller (Vendor: 054c Product: 0ce6)')).toBe('✕');
    expect(padButtonName('Pad0', 'Pro Controller (Vendor: 057e Product: 2009)')).toBe('B');
    expect(padButtonName('Pad0', 'Xbox Wireless Controller')).toBe('A');
    expect(padButtonName('Pad25')).toBe('Button 26');
  });
});
