import type { Hit, Hittable, Side } from '../combat/Hittable';
import { copyVec, type Vec3 } from '../utils/MathUtils';

export interface WetnessConfig {
  /** Drops from bots that soak the player. */
  hitsNeeded: number;
  /** Seconds without a hit before drying starts. */
  dryDelay: number;
  /** Share that dries per second. */
  dryRate: number;
  /** Seconds after returning to the start during which nothing hits the player. */
  protectionTime: number;
}

/** How wet the player is. Getting soaked sends the player back to the start, nothing worse. */
export class PlayerWetness implements Hittable {
  private wetness = 0;
  private sinceHit = Infinity;
  private protectionLeft = 0;

  constructor(
    readonly side: Side,
    readonly competitorId: string,
    private readonly config: WetnessConfig,
    readonly feet: () => Readonly<Vec3>,
    private readonly centreHeight: number,
    private readonly onHit: (hit: Hit) => void,
    /** Null if it was the rain. */
    private readonly onSoaked: (hit: Hit | null) => void,
  ) {}

  /** From 0 (dry) to 1 (soaked). */
  get level(): number {
    return this.wetness;
  }

  get isProtected(): boolean {
    return this.protectionLeft > 0;
  }

  /** Not taking part right now; nothing hits the player. */
  isAway = false;

  get isDown(): boolean {
    return this.isAway || this.isProtected;
  }

  centre(out: Vec3): Vec3 {
    copyVec(out, this.feet());
    out.y += this.centreHeight;
    return out;
  }

  takeHit(hit: Hit): void {
    if (this.isDown) return;
    this.sinceHit = 0;
    this.wetness = Math.min(1, this.wetness + hit.power / this.config.hitsNeeded);
    if (this.wetness < 1 - 1e-6) {
      this.onHit(hit);
      return;
    }
    this.reset();
    this.onSoaked(hit);
  }

  /** `share` is how much of what soaks. Rain also reaches people who are protected or away. */
  rain(share: number): void {
    this.sinceHit = 0;
    this.wetness = Math.min(1, this.wetness + share);
    if (this.wetness < 1 - 1e-6) return;
    this.reset();
    this.onSoaked(null);
  }

  step(dt: number): void {
    this.protectionLeft = Math.max(0, this.protectionLeft - dt);
    this.sinceHit += dt;
    if (this.sinceHit > this.config.dryDelay) this.wetness = Math.max(0, this.wetness - this.config.dryRate * dt);
  }

  /** Dry, and protected for a moment. */
  reset(): void {
    this.wetness = 0;
    this.sinceHit = Infinity;
    this.protectionLeft = this.config.protectionTime;
  }
}
