import type { FiringMode } from '../weapons/WeaponConfig';
import type { WeaponInput } from '../weapons/WeaponManager';

/**
 * Pressing once instead of holding: a press starts a spray or pulls back the
 * slingshot, the next one stops or shoots. Weapons with single shots work as
 * always, because every second press would be lost.
 */
export class TriggerLatch {
  private on = false;
  private wasHeld = false;
  private slot = -1;

  /** Call for every simulation step. `slot` and `firing` belong to the weapon in hand. */
  apply(input: WeaponInput, slot: number, firing: FiringMode['type']): WeaponInput {
    const pressed = input.trigger && !this.wasHeld;
    this.wasHeld = input.trigger;
    const switches = input.cycle !== 0 || (input.select !== null && input.select !== slot);
    if (switches || slot !== this.slot) this.on = false;
    this.slot = slot;
    // A press that is still held must not count for the next weapon.
    if (switches) return { ...input, trigger: pressed };
    if (firing === 'single') return input;
    if (pressed) this.on = !this.on;
    return { ...input, trigger: this.on };
  }

  /** Lets go. A press that is still held does not count again. */
  clear(): void {
    this.on = false;
  }
}
