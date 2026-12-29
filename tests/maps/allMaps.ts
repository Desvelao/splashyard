import { MAPS } from '../../src/maps/maps';

/** Every map in the list of the game, loaded. */
export const ALL_MAPS = await Promise.all(MAPS.map(({ load }) => load()));
