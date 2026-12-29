import type { CarriedItem } from '../items/CarriedItems';
import type { Vec3 } from '../utils/MathUtils';
import type { GameModeContext, Present } from './GameMode';

/** Metres to the side and in height at which something is touched. */
const REACH = 1.2;
const REACH_UP = 1.6;

export function touches({ position }: Present, place: Readonly<Vec3>): boolean {
  return Math.hypot(position.x - place.x, position.z - place.z) < REACH && Math.abs(position.y - place.y) < REACH_UP;
}

/** Puts an item down where everybody can reach it, and tells the others. */
export function dropItem({ items, dropPlace, itemChanged }: GameModeContext, item: CarriedItem, returnAfter?: number): void {
  const { carrier } = item;
  items!.drop(item, dropPlace(item.position), returnAfter);
  itemChanged('dropped', item, carrier);
}

/** Carried items follow. Those whose carrier has left the map are dropped. */
export function moveItems(context: GameModeContext, present: readonly Present[], returnAfter?: number): void {
  const { items } = context;
  const find = (id: string): Readonly<Vec3> | undefined => present.find(({ competitor }) => competitor.id === id)?.position;
  for (const item of items!.items) {
    if (item.carrier !== null && !find(item.carrier)) dropItem(context, item, returnAfter);
  }
  items!.follow(find);
}
