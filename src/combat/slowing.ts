/** How much somebody is slowed: the share of the normal speed, and the seconds left. */
export interface Slowing {
  factor: number;
  left: number;
}

/** What counts after another hit: a weaker slowing never replaces a stronger one that is still active. */
export function slowedBy(now: Slowing, factor: number, seconds: number): Slowing {
  if (now.left > 0 && factor > now.factor) return now;
  return { factor, left: now.left > 0 && factor === now.factor ? Math.max(now.left, seconds) : seconds };
}
