import { t, tText } from '../i18n/language';

/**
 * Which keys and buttons do what. Keys have the codes of the browser, such as
 * "KeyW". Mouse buttons are "Mouse0" to "Mouse2", and the buttons of a
 * controller "Pad0" and so on, in the standard order of browsers.
 */
export type Bindings<A extends string> = Readonly<Record<A, readonly string[]>>;

export const SLOTS = 2;

/** English, for `tText`. */
export const KEY_ACTIONS = {
  forward: 'Forward',
  back: 'Back|move',
  left: 'Left',
  right: 'Right',
  lookLeft: 'Look left',
  lookRight: 'Look right',
  lookUp: 'Look up',
  lookDown: 'Look down',
  use: 'Use weapon',
  jump: 'Jump',
  run: 'Run',
  reload: 'Refill',
  weapon1: 'Weapon 1',
  weapon2: 'Weapon 2',
  weapon3: 'Weapon 3',
  weapon4: 'Weapon 4',
  weapon5: 'Weapon 5',
  weapon6: 'Weapon 6',
  weapon7: 'Weapon 7',
  weapon8: 'Weapon 8',
  next: 'Next weapon',
  previous: 'Previous weapon',
  mute: 'Sound on or off',
} as const;
export type KeyAction = keyof typeof KEY_ACTIONS;

export const PAD_ACTIONS = {
  use: 'Use weapon',
  jump: 'Jump',
  reload: 'Refill',
  next: 'Next weapon',
  previous: 'Previous weapon',
  weapon1: 'Weapon 1',
  weapon2: 'Weapon 2',
  weapon3: 'Weapon 3',
  weapon4: 'Weapon 4',
  weapon5: 'Weapon 5',
  weapon6: 'Weapon 6',
  weapon7: 'Weapon 7',
  weapon8: 'Weapon 8',
  mute: 'Sound on or off',
  pause: 'Pause',
} as const;
export type PadAction = keyof typeof PAD_ACTIONS;

export const WEAPON_ACTIONS = [
  'weapon1', 'weapon2', 'weapon3', 'weapon4', 'weapon5', 'weapon6', 'weapon7', 'weapon8',
] as const;

export const DEFAULT_KEYS: Bindings<KeyAction> = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  // Without keys, because a default that collides with a key of the player could reset all of them.
  lookLeft: [],
  lookRight: [],
  lookUp: [],
  lookDown: [],
  use: ['Mouse0'],
  jump: ['Space'],
  run: ['ShiftLeft', 'ShiftRight'],
  reload: ['KeyR'],
  weapon1: ['Digit1'],
  weapon2: ['Digit2'],
  weapon3: ['Digit3'],
  weapon4: ['Digit4'],
  weapon5: ['Digit5'],
  weapon6: ['Digit6'],
  weapon7: ['Digit7'],
  weapon8: ['Digit8'],
  next: [],
  previous: [],
  mute: ['KeyM'],
};

export const DEFAULT_PAD: Bindings<PadAction> = {
  use: ['Pad7'],
  jump: ['Pad0'],
  reload: ['Pad2'],
  next: ['Pad5', 'Pad15'],
  previous: ['Pad4', 'Pad14'],
  weapon1: [],
  weapon2: [],
  weapon3: [],
  weapon4: [],
  weapon5: [],
  weapon6: [],
  weapon7: [],
  weapon8: [],
  mute: ['Pad8'],
  pause: ['Pad9'],
};

/** Buttons with a fixed meaning in menus. */
export const MENU_PAD = { press: 'Pad0', back: 'Pad1', resume: 'Pad9', up: 'Pad12', down: 'Pad13', left: 'Pad14', right: 'Pad15' };

const PAD_CODE = /^Pad\d{1,2}$/;
const MOUSE_CODE = /^Mouse[0-2]$/;
const KEY_CODE = /^[A-Z][A-Za-z0-9]{1,24}$/;
/** Browsers and operating systems use these themselves. Ctrl+W, for example, would close the game. */
const RESERVED = /^(Escape|Tab|Control|Alt|Meta|OS|F\d+$|ContextMenu|CapsLock|NumLock|ScrollLock|PrintScreen|Pause|Power|Sleep|WakeUp|Browser|Media|Audio|Launch|Unidentified|Mouse|Pad\d)/;

export const isPadCode = (code: string): boolean => PAD_CODE.test(code);
export const isKeyCode = (code: string): boolean => MOUSE_CODE.test(code) || (KEY_CODE.test(code) && !RESERVED.test(code));

/** Reads stored bindings. If an important action would have no key, everything becomes the default. */
export function readBindings<A extends string>(
  data: unknown,
  defaults: Bindings<A>,
  isCode: (code: string) => boolean,
): Bindings<A> {
  if (typeof data !== 'object' || data === null) return defaults;
  const stored = data as Partial<Record<string, unknown>>;
  const actions = Object.keys(defaults) as A[];
  const used = new Set<string>();
  const result = {} as Record<A, string[]>;
  const take = (codes: readonly unknown[]): string[] => {
    const free: string[] = [];
    for (const code of codes) {
      if (typeof code !== 'string' || !isCode(code) || used.has(code) || free.length === SLOTS) continue;
      used.add(code);
      free.push(code);
    }
    return free;
  };
  const isStored = (action: A): boolean => Array.isArray(stored[action]);
  // Defaults for what is missing only get what the player has not used.
  for (const action of actions) if (isStored(action)) result[action] = take(stored[action] as unknown[]);
  for (const action of actions) if (!isStored(action)) result[action] = take(defaults[action]);
  // A weapon that was added later may stay without a key if the player uses that key already. The wheel reaches it, too.
  const canWait = (action: A): boolean => !isStored(action) && WEAPON_ACTIONS.some((weapon) => weapon === action);
  const isLost = (action: A): boolean => defaults[action].length > 0 && result[action].length === 0 && !canWait(action);
  return actions.some(isLost) ? defaults : result;
}

export type Rebound<A extends string> = { bindings: Bindings<A> } | { refusal: 'reserved' } | { refusal: 'needed'; by: A };

/**
 * Gives an action another key. If another action has that key already, the two
 * are swapped, so that nothing is left without a key by accident.
 */
export function rebind<A extends string>(
  bindings: Bindings<A>,
  defaults: Bindings<A>,
  action: A,
  slot: number,
  code: string,
  isCode: (code: string) => boolean,
): Rebound<A> {
  if (!isCode(code)) return { refusal: 'reserved' };
  const old = bindings[action][slot];
  const place = old === undefined ? bindings[action].length : slot;
  const next: Record<A, readonly string[]> = { ...bindings };
  const owner = (Object.keys(bindings) as A[]).find((one) => bindings[one].includes(code));
  if (owner !== undefined) {
    if (old === undefined) {
      if (owner === action) return { bindings };
      if (bindings[owner].length === 1 && defaults[owner].length > 0) return { refusal: 'needed', by: owner };
      next[owner] = bindings[owner].filter((one) => one !== code);
    } else {
      next[owner] = bindings[owner].map((one) => (one === code ? old : one));
    }
  }
  const codes = [...next[action]];
  codes[place] = code;
  next[action] = codes;
  return { bindings: next };
}

const KEY_NAMES: Record<string, string> = {
  Mouse0: 'Left button', Mouse1: 'Middle button', Mouse2: 'Right button',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  ShiftLeft: 'Shift', ShiftRight: 'Right Shift',
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Backquote: '`',
  Backslash: '\\', Comma: ',', Period: '.', Slash: '/', IntlBackslash: '<',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .',
};

/** `layout` tells what is printed on the keys, if the browser knows. */
export function keyName(code: string, layout: ReadonlyMap<string, string> | null = null): string {
  // The numbers must not become the signs that some layouts have there.
  const digit = /^Digit(\d)$/.exec(code)?.[1];
  if (digit) return digit;
  const printed = layout?.get(code);
  if (printed && printed.trim()) return printed.toUpperCase();
  return tText(KEY_NAMES[code] ?? code.replace(/^Key/, '').replace(/^Numpad/, 'Num ').replace(/([a-z])([A-Z])/g, '$1 $2'));
}

const STICKS = [t('Left stick'), t('Right stick')];
const DIRECTIONS = [t('Pad up'), t('Pad down'), t('Pad left'), t('Pad right')];
const PAD_NAMES = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', ...STICKS, ...DIRECTIONS, 'Xbox'],
  playstation: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3', ...DIRECTIONS, 'PS'],
  // The standard order goes by position, and the letters are elsewhere here.
  nintendo: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '-', '+', ...STICKS, ...DIRECTIONS, 'Home'],
};

/** Names as printed on the controller, as far as its description tells the maker. */
export function padButtonName(code: string, padId: string | null = null): string {
  const id = padId ?? '';
  const kind = /playstation|dualshock|dualsense|sony|054c|^wireless controller/i.test(id)
    ? 'playstation'
    : /nintendo|joy-?con|switch|057e/i.test(id)
      ? 'nintendo'
      : 'xbox';
  const index = Number(code.slice(3));
  return PAD_NAMES[kind][index] ?? t('Button {number}', { number: index + 1 });
}
