import { ADJECTIVES, ANIMALS, nameText, type PlayerName } from '../net/names';
import { currentTranslation, tText } from './language';

/** The name of a person or a bot as it is shown. `name` is English, as the server sends it. */
export function shownName(name: string): string {
  const [first, second, ...rest] = name.split(' ');
  const adjective = ADJECTIVES.findIndex((one) => one === first);
  const animal = ANIMALS.findIndex((one) => one === second);
  if (adjective < 0 || animal < 0 || rest.length > 0) return tText(name);
  return currentTranslation()?.playerName(adjective, animal) ?? name;
}

/** A typed name stays as it is. */
export const shownPlayer = (name: PlayerName): string => (typeof name === 'string' ? name : shownName(nameText(name)));
