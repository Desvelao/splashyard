import type { MapConfig } from '../MapConfig';

export interface MapEntry {
  id: string;
  name: string;
  description: string;
  /** Each map is a separate file that is only downloaded when it is chosen. */
  load(): Promise<MapConfig>;
}

/** In the order of the start screen. The first one is the default. */
export const MAPS: readonly MapEntry[] = [
  {
    id: 'playground',
    name: 'Playground',
    description: 'Slide tower, bridge, swings, climbing frame, tunnel and sandbox.',
    load: async () => (await import('./playground')).PLAYGROUND,
  },
  {
    id: 'backyard',
    name: 'Backyard',
    description: 'Small garden with a pool, treehouse, trampoline and hedges.',
    load: async () => (await import('./backyard')).BACKYARD,
  },
  {
    id: 'candy-world',
    name: 'Candy World',
    description: 'Chocolate river with bridges, a cake to climb, a gingerbread house and bouncy marshmallows.',
    load: async () => (await import('./candyWorld')).CANDY_WORLD,
  },
  {
    id: 'water-park',
    name: 'Water Park',
    description: 'Two pools with a bridge, high slide towers, fountains and palm trees.',
    load: async () => (await import('./waterPark')).WATER_PARK,
  },
  {
    id: 'toy-store',
    name: 'Toy Store',
    description: 'Giant shelves, a toy train, towers of blocks to climb and two checkouts.',
    load: async () => (await import('./toyStore')).TOY_STORE,
  },
  {
    id: 'pirate-island',
    name: 'Pirate Island',
    description: 'Big island with two ships, a hill with a cave, lagoons with bridges, a palm grove and a village.',
    load: async () => (await import('./pirateIsland')).PIRATE_ISLAND,
  },
  {
    id: 'toy-castle',
    name: 'Toy Castle',
    description: 'Big map with two castles behind moats, a market square, a village, hedges and an orchard.',
    load: async () => (await import('./toyCastle')).TOY_CASTLE,
  },
  {
    id: 'space-station',
    name: 'Space Station',
    description: 'Big moon base with a rocket, tunnels, greenhouses, rovers and moon jumps onto high lookouts.',
    load: async () => (await import('./spaceStation')).SPACE_STATION,
  },
];
