import { describe, expect, it } from 'vitest';
import { cleanName, fallbackName, freeName, isPlayerName, nameText } from '../../src/net/names';

describe('typed names', () => {
  it('are tidied, or refused', () => {
    expect(cleanName('  Super   Alex ')).toBe('Super Alex');
    expect(cleanName("Zoë O'Neil_2")).toBe("Zoë O'Neil_2");
    for (const bad of ['', 'a', 'x'.repeat(17), '<b>', '-dash', 'a\u200bb', 'me@home']) expect(cleanName(bad), bad).toBeNull();
    expect(isPlayerName('Alex')).toBe(true);
    expect(isPlayerName(' Alex')).toBe(false);
  });

  it('are different from each other in a room, and not too long', () => {
    expect(freeName('Alex', [])).toBe('Alex');
    expect(freeName('Alex', ['alex', 'Alex 2'])).toBe('Alex 3');
    expect(freeName('x'.repeat(16), ['x'.repeat(16)])).toBe(`${'x'.repeat(14)} 2`);
  });

  it('have a ready-made one to stand in, always the same', () => {
    expect(fallbackName('some-profile')).toEqual(fallbackName('some-profile'));
    expect(isPlayerName(fallbackName('some-profile'))).toBe(true);
    expect(nameText('Alex')).toBe('Alex');
  });
});
