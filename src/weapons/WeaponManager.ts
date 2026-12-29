import { copyVec, type Triple, type Vec3 } from '../utils/MathUtils';
import { addSpread, aimFromMuzzle, type Shot } from './aiming';
import { roundColor } from './balloonMotion';
import type { RayCaster, Shooter } from './Projectile';
import type { ProjectileManager } from './ProjectileManager';
import { tankColor } from './tankLevel';
import { Weapon } from './Weapon';
import type { WeaponConfig } from './WeaponConfig';

export interface WeaponInput {
  trigger: boolean;
  /** True only on the step in which reload was pressed. */
  reload: boolean;
  /** Weapon slot to switch to, counted from 0. */
  select: number | null;
  /** Switches to the next (1) or previous (-1) weapon. */
  cycle: number;
  /** The tanks show what is left, so shots have the colour of the liquid they use up. */
  showsTanks?: boolean;
}

export interface Aim {
  eye: Vec3;
  yaw: number;
  pitch: number;
}

/** Seconds after switching before the new weapon can be used. */
export const SWITCH_TIME = 0.3;

/** The weapons a player carries: switching, and turning input and aim into projectiles. */
export class WeaponManager {
  readonly weapons: readonly Weapon[];
  /** Whether the weapon of each slot may be used. The slots are always the same, so keys keep their meaning. */
  private readonly allowed: readonly boolean[];
  private index: number;
  private firing = false;
  private switchLeft = 0;
  private triggerWasHeld = false;
  /** A press made while a weapon was being raised; answered as soon as it is ready. */
  private pressWaiting = false;
  /** Seconds since the last shot with the weapon in hand. */
  private quietTime = Infinity;
  /** Where the latest shot began. */
  readonly lastShot: Shot = { origin: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: -1 } };

  constructor(
    configs: readonly WeaponConfig[],
    private readonly muzzle: Triple,
    private readonly shooter: Shooter,
    private readonly projectiles: ProjectileManager,
    private readonly rayCast: RayCaster,
    private readonly random: () => number = Math.random,
    /** Ids. Null for all weapons. */
    allowed: readonly string[] | null = null,
  ) {
    this.weapons = configs.map((config) => new Weapon(config));
    this.allowed = configs.map(({ id }) => allowed === null || allowed.includes(id));
    if (!this.allowed.includes(true)) throw new Error('At least one weapon must be allowed');
    this.index = this.allowed.indexOf(true);
  }

  get activeIndex(): number {
    return this.index;
  }

  isAllowed(slot: number): boolean {
    return this.allowed[slot] ?? false;
  }

  get active(): Weapon {
    return this.weapons[this.index]!;
  }

  /** True while the trigger produces shots. */
  get isFiring(): boolean {
    return this.firing;
  }

  /** Goes from 1 to 0 while a newly chosen weapon is raised. */
  get switchProgress(): number {
    return this.switchLeft / SWITCH_TIME;
  }

  get sinceShot(): number {
    return this.quietTime;
  }

  /** Returns the number of shots fired in this step. */
  step(input: WeaponInput, aim: Aim, dt: number): number {
    if (input.select !== null) this.select(input.select);
    else if (input.cycle !== 0) this.select(this.neighbour(input.cycle));

    const pressed = input.trigger && !this.triggerWasHeld;
    this.triggerWasHeld = input.trigger;
    this.quietTime += dt;
    this.firing = false;
    if (this.switchLeft > 0) {
      this.pressWaiting ||= pressed;
      this.switchLeft = Math.max(0, this.switchLeft - dt);
      return 0;
    }

    // Only the weapon in hand reloads; the others keep the state they were left in.
    const weapon = this.active;
    const { config } = weapon;
    const trigger = input.trigger || this.pressWaiting;
    this.pressWaiting = false;
    const shots = weapon.step(trigger, input.reload, dt);
    this.firing = trigger && !weapon.isReloading;
    if (shots === 0) return 0;

    this.quietTime = 0;
    const { origin, direction } = aimFromMuzzle(aim, this.muzzle, config.aimLift, this.rayCast, this.shooter.bodyId);
    copyVec(this.lastShot.origin, origin);
    copyVec(this.lastShot.direction, direction);
    for (let i = 0; i < shots; i++) {
      const spread = addSpread(direction, config.spread, this.random);
      const round = weapon.ammo + shots - i;
      // In a team, paint has the colour of the team, which decides who owns an area.
      const fromTank = input.showsTanks && !this.shooter.paint ? tankColor(config, round) : undefined;
      const color = roundColor(config, round) ?? fromTank;
      this.lastShot.color = color;
      this.projectiles.fire(config, origin, spread, this.shooter, weapon.lastShotCharge, this.random, color);
    }
    return shots;
  }

  /** The next allowed weapon in a direction. */
  private neighbour(direction: number): number {
    const { length } = this.weapons;
    let index = this.index;
    do index = (index + direction + length) % length;
    while (!this.allowed[index]);
    return index;
  }

  select(index: number): void {
    if (index === this.index || !this.isAllowed(index)) return;
    this.active.release();
    this.index = index;
    this.pressWaiting = false;
    this.switchLeft = SWITCH_TIME;
    this.quietTime = Infinity;
  }

  /** Takes over the state of the game server. */
  correct(slot: number, ammo: number, reloadLeft: number): void {
    if (slot !== this.index && this.weapons[slot]) {
      this.index = slot;
      this.switchLeft = 0;
      this.quietTime = Infinity;
    }
    this.active.correct(ammo, reloadLeft);
  }

  /** Forgets a half-pulled trigger, e.g. when the game is paused. */
  releaseTrigger(): void {
    this.firing = this.triggerWasHeld = this.pressWaiting = false;
    this.active.release();
  }

  /** Refills everything and takes the given weapon in hand, or the first one if it is not allowed. */
  reset(startWeapon?: string): void {
    for (const weapon of this.weapons) weapon.reset();
    const start = this.weapons.findIndex(({ config }) => config.id === startWeapon);
    this.index = this.isAllowed(start) ? start : this.allowed.indexOf(true);
    this.switchLeft = 0;
    this.firing = this.triggerWasHeld = this.pressWaiting = false;
    this.quietTime = Infinity;
  }
}
