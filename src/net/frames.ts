import type { MoveInput } from '../player/PlayerMovement';
import type { WeaponInput } from '../weapons/WeaponManager';
import { KEYS, type InputFrame } from './protocol';

/** Translates between the input of the game and what is sent. */

export function packFrame(move: MoveInput, weapon: WeaponInput, yaw: number, pitch: number): InputFrame {
  const keys =
    (move.forward > 0 ? KEYS.forward : 0) |
    (move.forward < 0 ? KEYS.back : 0) |
    (move.right > 0 ? KEYS.right : 0) |
    (move.right < 0 ? KEYS.left : 0) |
    (move.run ? KEYS.run : 0) |
    (move.jump ? KEYS.jump : 0) |
    (weapon.trigger ? KEYS.trigger : 0) |
    (weapon.reload ? KEYS.reload : 0) |
    (weapon.showsTanks ? KEYS.showsTanks : 0);
  return [keys, yaw, pitch, weapon.select ?? -1, weapon.cycle];
}

export function unpackFrame([keys, , , select, cycle]: InputFrame): { move: MoveInput; weapon: WeaponInput } {
  const pressed = (key: number): boolean => (keys & key) !== 0;
  return {
    move: {
      forward: Number(pressed(KEYS.forward)) - Number(pressed(KEYS.back)),
      right: Number(pressed(KEYS.right)) - Number(pressed(KEYS.left)),
      run: pressed(KEYS.run),
      jump: pressed(KEYS.jump),
    },
    weapon: {
      trigger: pressed(KEYS.trigger),
      reload: pressed(KEYS.reload),
      select: select < 0 ? null : select,
      cycle,
      showsTanks: pressed(KEYS.showsTanks),
    },
  };
}

/** Both sides use this seed for a frame, so that spread and colours are the same. */
export function frameSeed(seed: number, frame: number): number {
  return (Math.imul(frame, 0x9e3779b1) ^ seed) | 0;
}
