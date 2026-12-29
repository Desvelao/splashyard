import * as pc from 'playcanvas';
import { HELD_WEAPON } from '../game/GameConfig';
import { attach } from '../models/figures/Figure';
import { createWeapon, gripOf, MOVING_PART, showLevels, tanksOf } from '../models/weapons';
import type { ViewMotion } from '../player/ViewMotion';
import type { ColorName, VisualStyle } from '../style/VisualStyle';
import { AT_REST, PART_AT_REST, reloadMotion, type ReloadMotion } from './reloadMotion';
import { throwMotion } from './balloonMotion';
import { BalloonView } from './BalloonView';
import { SlingView } from './SlingView';
import { tankFill } from './tankLevel';
import type { Weapon } from './Weapon';
import type { WeaponManager } from './WeaponManager';

const KICK_TIME = 0.15;
/** Metres. All movement is backwards or down, so that weapons never poke into walls. */
const KICK = 0.02;
const LOWERED = 0.16;
const KICK_TILT = 5;

/** A part of a model that moves during a refill, and where it belongs. */
interface MovingPart {
  entity: pc.Entity;
  home: pc.Vec3;
}

/** Shows the weapon in the player's hand, with recoil, charging, reloading, switching and walking. */
export class HeldWeaponView {
  private readonly root = new pc.Entity('held-weapon');
  private readonly models: readonly pc.Entity[];
  /** For each model. */
  private readonly parts: readonly (readonly MovingPart[])[];
  /** For each model; null for those without movements of their own. */
  private readonly details: ReadonlyArray<SlingView | BalloonView | null>;
  private readonly arm = new pc.Entity('arm');

  constructor(
    camera: pc.Entity,
    style: VisualStyle,
    private readonly weapons: WeaponManager,
    private readonly motion: ViewMotion,
    sleeve: ColorName,
  ) {
    this.models = weapons.weapons.map(({ config }) => createWeapon(style, config.model, { held: true }));
    for (const model of this.models) this.root.addChild(model);
    this.parts = this.models.map((model) =>
      (model.findByTag(MOVING_PART) as pc.Entity[]).map((entity) => ({ entity, home: entity.getLocalPosition().clone() })),
    );
    this.details = this.models.map((model) => {
      if (model.findByName('pouch')) return new SlingView(model);
      return model.findByName('balloon') ? new BalloonView(model, style) : null;
    });
    this.addArm(style, sleeve);
    this.root.setLocalScale(HELD_WEAPON.scale, HELD_WEAPON.scale, HELD_WEAPON.scale);
    camera.addChild(this.root);
  }

  setVisible(visible: boolean): void {
    this.root.enabled = visible;
  }

  /** Whether the weapons show how much is left. */
  showWeaponLevels(shown: boolean): void {
    for (const model of this.models) showLevels(model, shown);
  }

  render(): void {
    const { active, activeIndex, sinceShot, switchProgress } = this.weapons;
    const { motion } = this;
    this.models.forEach((model, i) => (model.enabled = i === activeIndex));
    this.arm.setLocalPosition(...gripOf(active.config.model));

    const isThrown = active.config.category === 'balloon';
    const recoil = isThrown ? 0 : Math.max(0, 1 - sinceShot / KICK_TIME);
    const thrown = throwMotion(isThrown ? sinceShot : Infinity);
    const reload = active.isReloading ? reloadMotion(active.config.model, active.reloadProgress) : AT_REST;
    this.moveParts(activeIndex, reload);
    this.details[activeIndex]?.render(active, sinceShot, reload);
    this.fillTanks(active, this.models[activeIndex]!, reload);
    // Ease in and out while a new weapon is raised.
    const lowered = switchProgress ** 2;
    const [x, y, z] = HELD_WEAPON.position;
    this.root.setLocalPosition(
      x + motion.weaponX,
      y + motion.weaponY - LOWERED * lowered - Math.max(reload.down, thrown.down),
      z + KICK * recoil + reload.back,
    );
    const [pitch, yaw, roll] = HELD_WEAPON.rotation;
    this.root.setLocalEulerAngles(
      pitch + reload.pitch + thrown.pitch + KICK_TILT * recoil + motion.swayPitch,
      yaw + reload.yaw + motion.swayYaw,
      roll + reload.roll - lowered * 20,
    );
  }

  private moveParts(index: number, { parts }: ReloadMotion): void {
    for (const { entity, home } of this.parts[index]!) {
      const { offset, turn, scale } = parts[entity.name] ?? PART_AT_REST;
      entity.enabled = scale > 0;
      if (scale === 0) continue;
      entity.setLocalPosition(home.x + offset[0], home.y + offset[1], home.z + offset[2]);
      entity.setLocalEulerAngles(...turn);
      entity.setLocalScale(scale, scale, scale);
    }
  }

  private fillTanks({ ammo, config, isReloading, reloadProgress }: Weapon, model: pc.Entity, { filled }: ReloadMotion): void {
    tanksOf(model).forEach((tank, i, { length }) => {
      const left = tankFill(ammo / config.ammoCapacity, i, length);
      const added = isReloading ? (filled[tank.name] ?? reloadProgress) : 0;
      tank.setFill(left + (1 - left) * added);
    });
  }

  /** A gloved hand and a sleeve in the colour of the player's character. */
  private addArm(style: VisualStyle, sleeve: ColorName): void {
    const held = { held: true };
    attach(this.root, this.arm, [0, 0, 0]);
    attach(this.arm, style.sphere(0.055, 'white', held), [0, 0, 0], { scale: [1, 1, 1.15] });
    // The forearm comes from below, at the right edge of the view.
    const forearm = attach(this.arm, new pc.Entity('forearm'), [0, 0, 0], { turn: [-48, 0, 22] });
    attach(forearm, style.cylinder(0.054, 0.03, 'white', held), [0, -0.06, 0]);
    attach(forearm, style.cylinder(0.05, 0.5, sleeve, held), [0, -0.32, 0]);
  }
}
