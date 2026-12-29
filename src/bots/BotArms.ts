import { Weapon } from '../weapons/Weapon';
import type { WeaponConfig } from '../weapons/WeaponConfig';
import { chooseWeapon, type Situation } from './chooseWeapon';

/** Everything that one bot carries, and what it has in its hands. */
export class BotArms {
  /** Of all slots, also those that are not allowed. */
  readonly models: readonly string[];
  private readonly carried: ReadonlyArray<{ slot: number; weapon: Weapon }>;
  private current = 0;

  constructor(
    /** One for every slot, in the order of the player's weapons. */
    weapons: readonly WeaponConfig[],
    isAllowed: (slot: number) => boolean,
    private readonly random: () => number,
  ) {
    this.models = weapons.map(({ model }) => model);
    this.carried = weapons.flatMap((config, slot) => (isAllowed(slot) ? [{ slot, weapon: new Weapon(config) }] : []));
    if (this.carried.length === 0) throw new Error('At least one weapon must be allowed');
    this.reset();
  }

  get slot(): number {
    return this.carried[this.current]!.slot;
  }

  get config(): WeaponConfig {
    return this.carried[this.current]!.weapon.config;
  }

  /** Takes the best weapon for this in its hands. */
  choose(situation: Situation): void {
    const options = this.carried.map(({ weapon }) => ({ config: weapon.config, ready: !weapon.isReloading }));
    this.current = chooseWeapon(options, situation, this.random);
  }

  /** Returns how many shots to fire. Weapons that were put away go on refilling. */
  step(trigger: boolean, dt: number): number {
    let shots = 0;
    this.carried.forEach(({ weapon }, i) => {
      const fired = weapon.step(trigger && i === this.current, false, dt);
      if (i === this.current) shots = fired;
    });
    return shots;
  }

  reset(): void {
    for (const { weapon } of this.carried) weapon.reset();
    const { length } = this.carried;
    this.current = length === 1 ? 0 : Math.floor(this.random() * length);
  }
}
