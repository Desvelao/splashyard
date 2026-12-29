/**
 * Ready-made names, sent as two numbers. Only if whoever runs the server allows
 * it, players can type a name instead. The others then see what was typed.
 */
export const ADJECTIVES = [
  'Happy', 'Brave', 'Sunny', 'Speedy', 'Fluffy', 'Lucky', 'Clever', 'Jolly', 'Sparkly', 'Bouncy',
  'Cosmic', 'Golden', 'Gentle', 'Merry', 'Mighty', 'Dizzy', 'Snowy', 'Zippy', 'Breezy', 'Cheerful',
] as const;

export const ANIMALS = [
  'Otter', 'Panda', 'Fox', 'Penguin', 'Koala', 'Tiger', 'Dolphin', 'Turtle', 'Rabbit', 'Owl',
  'Hedgehog', 'Lion', 'Seal', 'Parrot', 'Squirrel', 'Frog', 'Zebra', 'Badger', 'Unicorn', 'Dragon',
] as const;

export type ReadyName = [adjective: number, animal: number];
/** A ready-made name, or a typed one. */
export type PlayerName = ReadyName | string;

export const NAME_LENGTH = { min: 2, max: 16 } as const;
const TYPED = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} '_-]*$/u;

/** A typed name as it is kept, or null if it cannot be used. */
export function cleanName(typed: string): string | null {
  const name = typed.normalize('NFC').trim().replace(/\s+/g, ' ');
  return name.length >= NAME_LENGTH.min && name.length <= NAME_LENGTH.max && TYPED.test(name) ? name : null;
}

export function isPlayerName(value: unknown): value is PlayerName {
  if (typeof value === 'string') return cleanName(value) === value;
  const within = (index: unknown, list: readonly string[]): boolean =>
    Number.isInteger(index) && (index as number) >= 0 && (index as number) < list.length;
  return Array.isArray(value) && value.length === 2 && within(value[0], ADJECTIVES) && within(value[1], ANIMALS);
}

export function nameText(name: PlayerName): string {
  if (typeof name === 'string') return name;
  const [adjective, animal] = name;
  return `${ADJECTIVES[adjective]} ${ANIMALS[animal]}`;
}

export function randomName(random: () => number = Math.random): ReadyName {
  return [Math.floor(random() * ADJECTIVES.length), Math.floor(random() * ANIMALS.length)];
}

/** The wished name, or the next one that nobody else has. */
export function freeName(wished: PlayerName, taken: readonly string[]): PlayerName {
  if (typeof wished === 'string') return freeTypedName(wished, taken);
  const [adjective, animal] = wished;
  for (let i = 0; i < ADJECTIVES.length; i++) {
    const name: PlayerName = [(adjective + i) % ADJECTIVES.length, animal];
    if (!taken.includes(nameText(name))) return name;
  }
  return [adjective, animal];
}

function freeTypedName(wished: string, taken: readonly string[]): string {
  const used = new Set(taken.map((one) => one.toLowerCase()));
  let name = wished;
  for (let number = 2; used.has(name.toLowerCase()); number++) {
    name = `${wished.slice(0, NAME_LENGTH.max - String(number).length - 1).trimEnd()} ${number}`;
  }
  return name;
}

/** Shown instead of a typed name where those are not allowed. Always the same for the same seed. */
export function fallbackName(seed: string): ReadyName {
  let hash = 0;
  for (const sign of seed) hash = (Math.imul(hash, 31) + sign.codePointAt(0)!) >>> 0;
  return [hash % ADJECTIVES.length, Math.floor(hash / ADJECTIVES.length) % ANIMALS.length];
}
