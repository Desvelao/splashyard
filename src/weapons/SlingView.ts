import * as pc from 'playcanvas';
import { BALL_FALLS, type ReloadMotion } from './reloadMotion';
import { bandPose, nextBallSize, slingPull, spareBalls, STRETCH } from './slingMotion';
import type { Weapon } from './Weapon';

/** Parts shrink to this size instead of being switched off with every shot. */
const HIDDEN = 0.0001;

/** Stretches the bands of a slingshot and shows its balls. */
export class SlingView {
  private readonly pouch: pc.Entity;
  private readonly ball: pc.Entity;
  private readonly bands: ReadonlyArray<{ entity: pc.Entity; side: number }>;
  private readonly spares: ReadonlyArray<{ entity: pc.Entity; home: pc.Vec3 }>;
  private readonly restLength = bandPose(1, 0).length;

  constructor(model: pc.Entity) {
    const part = (name: string): pc.Entity => model.findByName(name) as pc.Entity;
    this.pouch = part('pouch');
    this.ball = part('ball');
    this.bands = [-1, 1].map((side) => ({ entity: part(`band${side}`), side }));
    const spares = model.find((node) => node.name.startsWith('spare-')) as pc.Entity[];
    this.spares = spares.map((entity) => ({ entity, home: entity.getLocalPosition().clone() }));
  }

  /** Call after the parts have been placed for the refill. */
  render(weapon: Weapon, sinceShot: number, { pull: tug = 0, filled }: ReloadMotion): void {
    const { ammo, config, charge, lastShotCharge, isReloading, reloadProgress } = weapon;
    const pull = slingPull(charge, sinceShot, lastShotCharge) + tug;
    for (const entity of [this.pouch, this.ball]) {
      const { x, y, z } = entity.getLocalPosition();
      entity.setLocalPosition(x, y, z + STRETCH * pull);
    }
    for (const { entity, side } of this.bands) {
      const { x, z, turn, length } = bandPose(side, pull);
      const longer = length / this.restLength;
      // Rubber gets thinner as it gets longer.
      const thickness = 1 / Math.sqrt(longer);
      entity.setLocalPosition(x, entity.getLocalPosition().y, z);
      entity.setLocalEulerAngles(0, turn, 0);
      entity.setLocalScale(thickness, thickness, longer);
    }

    const loaded = ammo > 0 || (isReloading && reloadProgress >= BALL_FALLS);
    const size = Math.max(HIDDEN, loaded ? this.ball.getLocalScale().x * nextBallSize(sinceShot) : 0);
    this.ball.setLocalScale(size, size, size);

    const left = spareBalls(ammo, config.ammoCapacity, this.spares.length);
    this.spares.forEach(({ entity, home }, i) => {
      const kept = i < left;
      if (kept) entity.setLocalPosition(home);
      const shown = kept || (isReloading && filled[entity.name] === 1) ? 1 : HIDDEN;
      entity.setLocalScale(shown, shown, shown);
    });
  }
}
