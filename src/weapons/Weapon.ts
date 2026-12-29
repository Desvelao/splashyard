import { clamp } from '../utils/MathUtils';
import type { WeaponConfig } from './WeaponConfig';

/** Trigger, ammunition and reloading for any weapon. Call `step` at a fixed rate. */
export class Weapon {
  private rounds: number;
  private cooldown = 0;
  /** Seconds left, or 0 when not reloading. */
  private reloadLeft = 0;
  private triggerWasHeld = false;
  /** A press, or with a charged weapon a tap, that has not been answered with a shot yet. */
  private pressWaiting = false;
  /** Seconds the trigger has been held to charge a shot. */
  private chargeTime = 0;
  private shotCharge = 1;

  constructor(readonly config: WeaponConfig) {
    this.rounds = config.ammoCapacity;
  }

  get ammo(): number {
    return this.rounds;
  }

  get isReloading(): boolean {
    return this.reloadLeft > 0;
  }

  /** Seconds until a reload is done, or 0. */
  get reloadTimeLeft(): number {
    return this.reloadLeft;
  }

  correct(ammo: number, reloadLeft: number): void {
    this.rounds = ammo;
    this.reloadLeft = reloadLeft;
  }

  /** How full the weapon looks, from 0 to 1. Rises smoothly during a reload. */
  get level(): number {
    const { ammoCapacity, reloadDuration } = this.config;
    const level = this.rounds / ammoCapacity;
    return this.isReloading ? 1 - (1 - level) * (this.reloadLeft / reloadDuration) : level;
  }

  /** Goes from 0 to 1 during a reload. */
  get reloadProgress(): number {
    return 1 - this.reloadLeft / this.config.reloadDuration;
  }

  /** How far a charged shot is pulled back, from 0 to 1. Always 0 for other weapons. */
  get charge(): number {
    const { firing } = this.config;
    return firing.type === 'charge' ? clamp(this.chargeTime / firing.seconds, 0, 1) : 0;
  }

  /** Strength of the shots returned by the latest `step`, from 0 to 1. */
  get lastShotCharge(): number {
    return this.shotCharge;
  }

  /** Returns how many shots to fire in this step. */
  step(trigger: boolean, reload: boolean, dt: number): number {
    const pressed = trigger && !this.triggerWasHeld;
    const released = !trigger && this.triggerWasHeld;
    this.triggerWasHeld = trigger;
    if (this.isReloading) {
      this.reloadLeft = Math.max(0, this.reloadLeft - dt);
      if (this.reloadLeft > 0) return 0;
      this.rounds = this.config.ammoCapacity;
    }

    this.cooldown -= dt;
    const shots = this.shotsNow(trigger, pressed, released, dt);
    // Waiting must not save up shots.
    this.cooldown = Math.max(0, this.cooldown);

    const refillWanted = reload && this.rounds < this.config.ammoCapacity;
    // Running dry refills by itself, so young players never get stuck.
    if (refillWanted || this.rounds === 0) {
      this.reloadLeft = this.config.reloadDuration;
      this.release();
    }
    return shots;
  }

  /** Forgets a half-finished trigger action, e.g. when switching weapons or pausing. */
  release(): void {
    this.chargeTime = 0;
    this.pressWaiting = false;
    this.triggerWasHeld = false;
  }

  reset(): void {
    this.release();
    this.rounds = this.config.ammoCapacity;
    this.cooldown = this.reloadLeft = 0;
  }

  private shotsNow(trigger: boolean, pressed: boolean, released: boolean, dt: number): number {
    const { firing } = this.config;
    switch (firing.type) {
      case 'auto': {
        let shots = 0;
        // Left-over time carries into the next step, so any fire rate is exact on average.
        while (trigger && this.shoot(1)) shots++;
        return shots;
      }
      case 'single':
        // A press during the cooldown counts as soon as it is over.
        if (pressed) this.pressWaiting = true;
        if (!this.pressWaiting || !this.shoot(1)) return 0;
        this.pressWaiting = false;
        return 1;
      case 'charge': {
        if (released && this.chargeTime > 0) {
          const strength = Math.max(firing.minimum, this.charge);
          this.chargeTime = 0;
          return this.shoot(strength) ? 1 : 0;
        }
        if (trigger) {
          if (this.cooldown > 0) return 0;
          // Pulling again takes the place of a tap that was still waiting.
          this.pressWaiting = false;
          this.chargeTime += dt;
          return 0;
        }
        // A tap during the cooldown, too short to pull: a weak shot as soon as it is over.
        if (released) this.pressWaiting = true;
        if (!this.pressWaiting || !this.shoot(firing.minimum)) return 0;
        this.pressWaiting = false;
        return 1;
      }
    }
  }

  /** Uses one round if the weapon is ready. */
  private shoot(charge: number): boolean {
    if (this.cooldown > 0 || this.rounds === 0) return false;
    this.cooldown += 1 / this.config.fireRate;
    this.rounds--;
    this.shotCharge = charge;
    return true;
  }
}
