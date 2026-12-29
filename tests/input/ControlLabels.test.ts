import { describe, expect, it } from 'vitest';
import { DEFAULT_KEYS } from '../../src/input/bindings';
import { ControlLabels } from '../../src/input/ControlLabels';
import { Settings } from '../../src/settings/Settings';

const weaponsRow = (keys: Partial<typeof DEFAULT_KEYS> = {}): string => {
  const settings = new Settings();
  settings.change({ keys: { ...DEFAULT_KEYS, ...keys } });
  return new ControlLabels(settings).list().find(([, action]) => action === 'Switch weapon')![0];
};
const none = { weapon1: [], weapon2: [], weapon3: [], weapon4: [], weapon5: [], weapon6: [], weapon7: [], weapon8: [] };

describe('the keys for weapons in the help', () => {
  it('are shortened while they are digits in a row', () => {
    expect(weaponsRow()).toBe('1 to 8, wheel');
    expect(weaponsRow({ weapon7: [], weapon8: [] })).toBe('1 to 6, wheel');
  });

  it('are all named otherwise, without gaps for missing ones', () => {
    expect(weaponsRow({ weapon2: ['KeyQ'], weapon3: [] })).toBe('1 Q 4 5 6 7 8, wheel');
  });

  it('leave only the wheel if there are none', () => {
    expect(weaponsRow(none)).toBe('Wheel');
  });
});
