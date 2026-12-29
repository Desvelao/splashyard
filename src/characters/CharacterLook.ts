import type { ColorName } from '../style/VisualStyle';

/** A choice on the character screen. */
export interface LookOption<T extends string = string> {
  id: T;
  name: string;
}

export const COSTUMES = [
  { id: 'astronaut', name: 'Astronaut' },
  { id: 'pirate', name: 'Pirate' },
  { id: 'dinosaur', name: 'Dinosaur' },
  { id: 'robot', name: 'Robot' },
  { id: 'superhero', name: 'Superhero' },
  { id: 'explorer', name: 'Explorer' },
  { id: 'cat', name: 'Cat' },
] as const satisfies readonly LookOption[];

export const LOOK_COLORS = [
  { id: 'toyRed', name: 'Red' },
  { id: 'toyOrange', name: 'Orange' },
  { id: 'toyYellow', name: 'Yellow' },
  { id: 'toyGreen', name: 'Green' },
  { id: 'toyBlue', name: 'Blue' },
  { id: 'toyPurple', name: 'Purple' },
  { id: 'pink', name: 'Pink' },
  { id: 'white', name: 'White' },
] as const satisfies readonly LookOption<ColorName>[];

/** 'costume' is whatever belongs to the costume. */
export const HATS = [
  { id: 'costume', name: 'Costume' },
  { id: 'party', name: 'Party hat' },
  { id: 'crown', name: 'Crown' },
  { id: 'propeller', name: 'Propeller cap' },
  { id: 'flower', name: 'Flower' },
  { id: 'beanie', name: 'Beanie' },
  { id: 'headphones', name: 'Headphones' },
  { id: 'wizard', name: 'Wizard hat' },
  { id: 'chef', name: 'Chef hat' },
  { id: 'star', name: 'Star' },
  { id: 'none', name: 'None' },
] as const satisfies readonly LookOption[];

export const BACKPACKS = [
  { id: 'costume', name: 'Costume' },
  { id: 'tank', name: 'Water tank' },
  { id: 'wings', name: 'Wings' },
  { id: 'balloon', name: 'Balloon' },
  { id: 'kite', name: 'Kite' },
  { id: 'rocket', name: 'Rocket' },
  { id: 'shell', name: 'Turtle shell' },
  { id: 'brush', name: 'Paintbrush' },
  { id: 'none', name: 'None' },
] as const satisfies readonly LookOption[];

export const EXTRAS = [
  { id: 'none', name: 'None' },
  { id: 'glasses', name: 'Glasses' },
  { id: 'scarf', name: 'Scarf' },
  { id: 'bowtie', name: 'Bow tie' },
] as const satisfies readonly LookOption[];

export type CostumeId = (typeof COSTUMES)[number]['id'];
export type LookColor = (typeof LOOK_COLORS)[number]['id'];
export type HatId = (typeof HATS)[number]['id'];
export type BackpackId = (typeof BACKPACKS)[number]['id'];
export type ExtraId = (typeof EXTRAS)[number]['id'];

/** How a character looks. Only for show: size, speed and hit shape are the same for everyone. */
export interface CharacterLook {
  costume: CostumeId;
  color: LookColor;
  hat: HatId;
  backpack: BackpackId;
  extra: ExtraId;
}

export const DEFAULT_LOOK: CharacterLook = {
  costume: 'astronaut',
  color: 'toyRed',
  hat: 'costume',
  backpack: 'costume',
  extra: 'none',
};

/** Replaces anything unknown by the default. */
export function readLook(value: unknown): CharacterLook {
  const data = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  const pick = <T extends string>(options: readonly LookOption<T>[], id: unknown, fallback: T): T =>
    options.find((option) => option.id === id)?.id ?? fallback;
  return {
    costume: pick(COSTUMES, data.costume, DEFAULT_LOOK.costume),
    color: pick(LOOK_COLORS, data.color, DEFAULT_LOOK.color),
    hat: pick(HATS, data.hat, DEFAULT_LOOK.hat),
    backpack: pick(BACKPACKS, data.backpack, DEFAULT_LOOK.backpack),
    extra: pick(EXTRAS, data.extra, DEFAULT_LOOK.extra),
  };
}
