import type { TeamId } from '../game/Competitor';
import type { MapConfig } from '../maps/MapConfig';
import { copyVec, type Vec3 } from '../utils/MathUtils';

export type ItemKind = 'flag' | 'duck';

/** A flag or the golden duck. */
export interface CarriedItem {
  readonly id: string;
  readonly kind: ItemKind;
  /** The team a flag belongs to. */
  readonly team: TeamId | null;
  /** Where it stands at the beginning. For flags, this is also the base. */
  readonly home: Readonly<Vec3>;
  /** Where it is now. Follows whoever carries it. */
  readonly position: Vec3;
  /** Id of the competitor. */
  carrier: string | null;
  isHome: boolean;
  /** Seconds until a dropped one goes home by itself. */
  returnLeft: number;
}

/** What others need to know about an item. */
export type ItemState = [id: string, carrier: string | null, x: number, y: number, z: number, isHome: boolean];

export type ItemChange = 'taken' | 'dropped' | 'returned' | 'scored';

/** Items that can be carried around: where they are and who has them. Who may do what is up to the game mode. */
export class CarriedItems {
  readonly items: readonly CarriedItem[];
  /** Goes up when an item changes hands, but not while it is carried around. */
  version = 0;

  constructor(kind: ItemKind, { flags, duck }: Pick<MapConfig, 'flags' | 'duck'>) {
    const create = (id: string, team: TeamId | null, [x, y, z]: readonly [number, number, number]): CarriedItem => ({
      id,
      kind,
      team,
      home: { x, y, z },
      position: { x, y, z },
      carrier: null,
      isHome: true,
      returnLeft: Infinity,
    });
    this.items =
      kind === 'duck' ? [create('duck', null, duck)] : [create('blue', 'blue', flags.blue), create('orange', 'orange', flags.orange)];
  }

  carriedBy(id: string): CarriedItem | undefined {
    return this.items.find(({ carrier }) => carrier === id);
  }

  take(item: CarriedItem, by: string): void {
    item.carrier = by;
    item.isHome = false;
    item.returnLeft = Infinity;
    this.version++;
  }

  /** Leaves it at a place, from where it goes home after some time. */
  drop(item: CarriedItem, place: Readonly<Vec3>, returnAfter = Infinity): void {
    item.carrier = null;
    copyVec(item.position, place);
    item.returnLeft = returnAfter;
    this.version++;
  }

  sendHome(item: CarriedItem): void {
    item.carrier = null;
    item.isHome = true;
    item.returnLeft = Infinity;
    copyVec(item.position, item.home);
    this.version++;
  }

  /** Lets carried items follow. `find` returns the place of a competitor, if known. */
  follow(find: (id: string) => Readonly<Vec3> | undefined): void {
    for (const { carrier, position } of this.items) {
      const place = carrier === null ? undefined : find(carrier);
      if (place) copyVec(position, place);
    }
  }

  reset(): void {
    for (const item of this.items) this.sendHome(item);
  }

  save(): ItemState[] {
    return this.items.map(({ id, carrier, position: { x, y, z }, isHome }) => [id, carrier, x, y, z, isHome]);
  }

  /** Takes over the state of the game server. */
  restore(states: readonly ItemState[]): void {
    for (const [id, carrier, x, y, z, isHome] of states) {
      const item = this.items.find((one) => one.id === id);
      if (item) Object.assign(item, { carrier, isHome }, { position: Object.assign(item.position, { x, y, z }) });
    }
    this.version++;
  }
}
