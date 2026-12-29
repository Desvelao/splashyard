import { PLAYER_CONFIG } from '../game/GameConfig';
import type { MoveInput } from '../player/PlayerMovement';
import { clamp } from '../utils/MathUtils';
import type { WeaponInput } from '../weapons/WeaponManager';
import { DEFAULT_PAD, MENU_PAD, WEAPON_ACTIONS, type Bindings, type PadAction } from './bindings';
import { stickToMove } from './stick';

/** Triggers report how far they are pulled, from 0 to 1. */
const PULLED = 0.3;
/** Sticks rarely rest exactly in the middle. */
const LOOK_DEAD = 0.15;
/** Degrees per second with the stick pushed all the way. */
const TURN_SPEED = { x: 200, y: 130 };
/** How far the stick has to be pushed to move through a menu. */
const MENU_PUSH = 0.5;
/** Seconds. After a stall the view must not jump. */
const LONGEST_FRAME = 0.1;

/** The parts of the browser's `Gamepad` that are used. */
export interface PadState {
  id: string;
  index: number;
  connected: boolean;
  axes: readonly number[];
  buttons: ReadonlyArray<{ pressed: boolean; value: number }>;
}

/** Degrees per second for a position of the right stick. Small movements are slow, for aiming. */
export function stickToLook(x: number, y: number): { x: number; y: number } {
  const push = Math.hypot(x, y);
  if (push < LOOK_DEAD) return { x: 0, y: 0 };
  const speed = clamp((push - LOOK_DEAD) / (1 - LOOK_DEAD), 0, 1) ** 2;
  return { x: (x / push) * speed * TURN_SPEED.x, y: (y / push) * speed * TURN_SPEED.y };
}

function heldButtons({ buttons }: PadState): Set<string> {
  const held = new Set<string>();
  buttons.forEach(({ pressed, value }, i) => {
    if (pressed || value > PULLED) held.add(`Pad${i}`);
  });
  return held;
}

/** The controller that was used last. Browsers have no events for it, so it has to be asked for every picture. */
export class GamepadControls {
  private state: PadState | null = null;
  private held: ReadonlySet<string> = new Set();
  private freshButtons: ReadonlySet<string> = new Set();
  /** Pressed before they could mean anything here. They count again once they have been let go. */
  private ignored = new Set<string>();
  /** Presses since the last simulation step, however short. */
  private readonly pressed = new Set<string>();
  private bindings: Bindings<PadAction> = DEFAULT_PAD;

  constructor(
    private readonly read: () => ReadonlyArray<PadState | null> = () => navigator.getGamepads?.() ?? [],
    private readonly hasFocus: () => boolean = () => document.hasFocus(),
  ) {}

  /** Description of the controller, or null if there is none. */
  get id(): string | null {
    return this.state?.id ?? null;
  }

  /** Buttons that went down with the latest poll. */
  get fresh(): ReadonlySet<string> {
    return this.freshButtons;
  }

  /** Direction for menus. At most one of the two is not 0. */
  get direction(): { x: number; y: number } {
    const has = (code: string): number => Number(this.isHeld(code));
    const x = has(MENU_PAD.right) - has(MENU_PAD.left);
    const y = has(MENU_PAD.down) - has(MENU_PAD.up);
    if (y !== 0) return { x: 0, y };
    if (x !== 0) return { x, y: 0 };
    const [stickX, stickY] = [this.axis(0), this.axis(1)];
    if (Math.max(Math.abs(stickX), Math.abs(stickY)) < MENU_PUSH) return { x: 0, y: 0 };
    return Math.abs(stickX) > Math.abs(stickY) ? { x: Math.sign(stickX), y: 0 } : { x: 0, y: Math.sign(stickY) };
  }

  setBindings(bindings: Bindings<PadAction>): void {
    this.bindings = bindings;
  }

  /** Call once per picture. */
  poll(): void {
    const pads = this.read().filter((pad) => pad !== null && pad.connected) as PadState[];
    const current = pads.find(({ index }) => index === this.state?.index);
    const isUsed = (pad: PadState): boolean =>
      heldButtons(pad).size > 0 || Math.hypot(pad.axes[0] ?? 0, pad.axes[1] ?? 0) > MENU_PUSH;
    const next = current && isUsed(current) ? current : (pads.find(isUsed) ?? current ?? pads[0] ?? null);
    if (next?.index !== this.state?.index) {
      this.held = new Set();
      this.ignored.clear();
    }
    this.state = next;
    const now = next ? heldButtons(next) : new Set<string>();
    if (!this.hasFocus()) {
      this.held = now;
      this.freshButtons = new Set();
      this.reset();
      this.state = next && { ...next, axes: [] };
      return;
    }
    for (const code of this.ignored) if (!now.has(code)) this.ignored.delete(code);
    this.freshButtons = new Set([...now].filter((code) => !this.held.has(code) && !this.ignored.has(code)));
    this.held = now;
    for (const code of this.freshButtons) this.pressed.add(code);
  }

  /** True for the picture in which the action was pressed. */
  isFresh(action: PadAction): boolean {
    return this.bindings[action].some((code) => this.freshButtons.has(code));
  }

  /** Movement of the view in pixels of a mouse, for a picture that took `dt` seconds. */
  takeLook(dt: number): { x: number; y: number } {
    const look = stickToLook(this.axis(2), this.axis(3));
    const pixels = Math.min(dt, LONGEST_FRAME) / PLAYER_CONFIG.mouseSensitivity;
    return { x: look.x * pixels, y: look.y * pixels };
  }

  takeMove(): MoveInput {
    return { ...stickToMove(this.axis(0), this.axis(1), 1), jump: this.take('jump') };
  }

  takeWeapon(): WeaponInput {
    const trigger = this.take('use') || this.bindings.use.some((code) => this.isHeld(code));
    const slot = WEAPON_ACTIONS.map((action) => this.take(action)).indexOf(true);
    return {
      trigger,
      reload: this.take('reload'),
      select: slot < 0 ? null : slot,
      cycle: Number(this.take('next')) - Number(this.take('previous')),
    };
  }

  /** Forgets everything. What is held now does nothing until it is pressed again. */
  reset(): void {
    this.pressed.clear();
    this.ignored = new Set(this.held);
  }

  private axis(index: number): number {
    return this.state?.axes[index] ?? 0;
  }

  private isHeld(code: string): boolean {
    return this.held.has(code) && !this.ignored.has(code);
  }

  /** Whether the action was pressed since the last call. */
  private take(action: PadAction): boolean {
    let taken = false;
    for (const code of this.bindings[action]) taken = this.pressed.delete(code) || taken;
    return taken;
  }
}
