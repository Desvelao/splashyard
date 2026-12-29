import type { Competitor } from '../game/Competitor';
import type { Vec3 } from '../utils/MathUtils';
import type { CarriedItems } from './CarriedItems';

/**
 * The most useful place to go to for somebody, for the arrow of the player and
 * for the bots. Null if anywhere is fine.
 */
export function objectiveOf({ id, team }: Competitor, { items }: CarriedItems): Readonly<Vec3> | null {
  const duck = items.find(({ kind }) => kind === 'duck');
  // Whoever has the duck should just keep away from the others.
  if (duck) return duck.carrier === id ? null : duck.position;

  const own = items.find((item) => item.team === team?.id);
  const other = items.find((item) => item.team !== team?.id);
  if (!own || !other) return null;
  if (other.carrier === id) return own.home;
  // On the ground: a touch is enough to save it.
  if (!own.isHome && own.carrier === null) return own.position;
  // A friend brings the other flag home already, so there is time to win back the own one.
  if (other.carrier !== null) return own.carrier !== null ? own.position : other.position;
  return other.position;
}
