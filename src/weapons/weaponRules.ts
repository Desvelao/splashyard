import { t, tText } from '../i18n/language';
import { PLAYER_WEAPONS } from './weapons';

/** Weapons that belong together, under a name. */
export interface WeaponPreset {
  name: string;
  /** Ids, never empty. */
  weapons: readonly string[];
}

/** What whoever runs the server lets others choose from. */
export interface WeaponRules {
  /** Players may also choose single weapons. */
  ownChoice: boolean;
  /** Never empty. The first one is used until somebody chooses. */
  presets: readonly WeaponPreset[];
}

/** The name of a preset, the ids of single weapons, or null for the first preset. */
export type WeaponChoice = string | readonly string[] | null;

export const WEAPON_IDS: readonly string[] = PLAYER_WEAPONS.map(({ id }) => id);
export const PRESET_LIMITS = { count: 12, name: 24 };

export const DEFAULT_WEAPON_RULES: WeaponRules = {
  ownChoice: true,
  presets: [
    { name: 'Everything', weapons: WEAPON_IDS },
    { name: 'Only water', weapons: ['water-gun', 'water-balloon'] },
    { name: 'Gentle', weapons: ['water-gun', 'bubble-gun', 'confetti-cannon'] },
    { name: 'Throw and aim', weapons: ['water-balloon', 'slingshot', 'snowball-launcher', 'foam-dart-blaster'] },
  ],
};

/** Known weapons, each once, in the order of the number keys. Null if anything else is in the list, or nothing. */
export function readWeapons(value: unknown): readonly string[] | null {
  if (!Array.isArray(value) || value.length === 0 || !value.every((id) => WEAPON_IDS.includes(id))) return null;
  return WEAPON_IDS.filter((id) => value.includes(id));
}

/** Null if it cannot be a choice. The name may be unknown, because presets can change at any time. */
export function readWeaponChoice(value: unknown): { choice: WeaponChoice } | null {
  if (value === null) return { choice: null };
  if (typeof value === 'string') return value.length <= PRESET_LIMITS.name ? { choice: value } : null;
  const choice = readWeapons(value);
  return choice && { choice };
}

/** Checks presets, wherever they come from. Throws an explanation for the administrator. */
export function readPresets(value: unknown): readonly WeaponPreset[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > PRESET_LIMITS.count) {
    throw new Error(`There must be 1 to ${PRESET_LIMITS.count} presets of weapons`);
  }
  const names = new Set<string>();
  return value.map((one: unknown) => {
    const preset = (typeof one === 'object' && one !== null ? one : {}) as Record<string, unknown>;
    const name = typeof preset.name === 'string' ? preset.name.trim() : '';
    if (!name || name.length > PRESET_LIMITS.name || /\p{C}/u.test(name)) {
      throw new Error(`Every preset of weapons needs a name with at most ${PRESET_LIMITS.name} characters`);
    }
    if (names.has(name.toLowerCase())) throw new Error(`Two presets of weapons have the name "${name}"`);
    names.add(name.toLowerCase());
    const weapons = preset.weapons === 'all' ? WEAPON_IDS : readWeapons(preset.weapons);
    if (!weapons) throw new Error(`The preset "${name}" needs all, or a list with at least one of: ${WEAPON_IDS.join(', ')}`);
    return { name, weapons };
  });
}

/** The preset in use, or null for an own choice. Presets that do not exist any more become the first one. */
export function presetOf({ ownChoice, presets }: WeaponRules, choice: WeaponChoice): WeaponPreset | null {
  if (typeof choice === 'object' && choice !== null && ownChoice && readWeapons(choice)) return null;
  return presets.find(({ name }) => name === choice) ?? presets[0]!;
}

/** The chosen weapons, without what a game adds. */
export function chosenWeapons(rules: WeaponRules, choice: WeaponChoice): readonly string[] {
  return presetOf(rules, choice)?.weapons ?? readWeapons(choice)!;
}

/** Everything that people carry in a match. Games that need a certain weapon always have it. */
export function allowedWeapons(rules: WeaponRules, choice: WeaponChoice, needed: string | null): readonly string[] {
  const chosen = chosenWeapons(rules, choice);
  return WEAPON_IDS.filter((id) => id === needed || chosen.includes(id));
}

/** Names that an administrator has written stay as they are. */
export function presetName(name: string): string {
  return DEFAULT_WEAPON_RULES.presets.some((preset) => preset.name === name) ? tText(name) : name;
}

/** For buttons and summaries. */
export function weaponsName(rules: WeaponRules, choice: WeaponChoice): string {
  const preset = presetOf(rules, choice);
  if (preset) return presetName(preset.name);
  const { length } = chosenWeapons(rules, choice);
  return length === 1 ? t('1 weapon') : t('{count} weapons', { count: length });
}
