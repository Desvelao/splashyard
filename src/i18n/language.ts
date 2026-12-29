import type { Message } from './es';

export type { Message };

/**
 * The language on the screen. English is the text in the code and in the data,
 * and the key for all other languages. The server always speaks English; the
 * browser translates what comes from there.
 */
export interface Translation {
  /** A key can end with | and a remark that tells two meanings apart. English does not show it. */
  messages: Readonly<Record<Message, string>>;
  /** For the ready-made names in net/names.ts. */
  playerName(adjective: number, animal: number): string;
}

/** Each with its own name for itself. */
export const LANGUAGES = [
  { id: 'en', name: 'English' },
  { id: 'es', name: 'Español' },
] as const;
export type Language = (typeof LANGUAGES)[number]['id'];

const LOADERS: Record<Exclude<Language, 'en'>, () => Promise<Translation>> = {
  es: async () => (await import('./es')).ES,
};

let language: Language = 'en';
let translation: Translation | null = null;
let patterns: ReadonlyArray<readonly [pattern: RegExp, name: string, message: string]> = [];

export const currentLanguage = (): Language => language;
export const currentTranslation = (): Translation | null => translation;

export function isLanguage(value: unknown): value is Language {
  return LANGUAGES.some(({ id }) => id === value);
}

/** The choice of the player, or else the first language of the browser that the game knows. */
export function pickLanguage(chosen: unknown, wanted: readonly string[]): Language {
  if (isLanguage(chosen)) return chosen;
  return wanted.map((tag) => tag.toLowerCase().split('-')[0]).find(isLanguage) ?? 'en';
}

/** Call before anything is shown: many texts are only looked up once. */
export async function useLanguage(next: Language): Promise<void> {
  translation = next === 'en' ? null : await LOADERS[next]();
  language = next;
  patterns = Object.entries(translation?.messages ?? {}).flatMap(([key, message]) => {
    const parts = /^([^{|]*)\{(\w+)\}([^{|]*)$/.exec(key);
    if (!parts) return [];
    const [before, after] = [parts[1]!, parts[3]!].map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    // Only numbers: a word could need another form.
    return [[new RegExp(`^${before}(\\d+)${after}$`), parts[2]!, message] as const];
  });
}

const fill = (text: string, values: Readonly<Record<string, string | number>>): string =>
  text.replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole));

/** A text of the game. The type check fails if a translation is missing. */
export function t(message: Message, values: Readonly<Record<string, string | number>> = {}): string {
  return fill(translation?.messages[message] ?? message.replace(/\|.*$/, ''), values);
}

/** A text from data or from the server. Unknown ones stay as they are. */
export function tText(text: string): string {
  const messages: Readonly<Record<string, string>> | undefined = translation?.messages;
  if (messages && Object.hasOwn(messages, text)) return messages[text]!;
  for (const [pattern, name, message] of patterns) {
    const value = pattern.exec(text)?.[1];
    if (value !== undefined) return fill(message, { [name]: value });
  }
  return text.replace(/\|.*$/, '');
}

/** Things to choose from, as they are shown. */
export function translated<T extends { name: string; description?: string }>(things: readonly T[]): T[] {
  return things.map((thing) => ({
    ...thing,
    name: tText(thing.name),
    ...(thing.description === undefined ? {} : { description: tText(thing.description) }),
  }));
}
