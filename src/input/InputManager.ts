import { PLAYER_CONFIG } from '../game/GameConfig';
import type { MoveInput } from '../player/PlayerMovement';
import type { WeaponInput } from '../weapons/WeaponManager';
import { DEFAULT_KEYS, WEAPON_ACTIONS, type Bindings, type KeyAction, type PadAction } from './bindings';
import { captureKey } from './captureKey';
import type { Device } from './ControlLabels';
import { GamepadControls } from './GamepadControls';
import { TouchControls } from './TouchControls';

/** Milliseconds between two weapon changes by wheel, because trackpads send many events. */
const WHEEL_PAUSE = 150;
/** Milliseconds to press a new key in the settings. */
const CAPTURE_TIME = 5000;

/** Turning with keys, in degrees per second. It begins slowly, so that a short press is enough for aiming. */
const KEY_LOOK = { slow: 35, fast: 140, /** Seconds until the full speed. */ rise: 0.6 };
/** Seconds of turning that a single picture can add. */
const LONGEST_FRAME = 0.1;

/** Multiplies how fast each device turns the view. */
export interface LookSpeeds {
  mouse: number;
  touch: number;
  pad: number;
}

/** How much to slow down the view near something to splash. Only asked while the view turns. */
export interface AimHelp {
  /** For mouse, keys and touch. */
  pointer(): number;
  pad(): number;
}

/**
 * Keyboard and mouse, a controller, or fingers on the screen. While nobody plays,
 * everything is ignored. With a mouse, playing means that the browser has captured
 * it. Keyboard and controller can be mixed at any time.
 */
export class InputManager {
  readonly pad = new GamepadControls();
  private readonly held = new Set<string>();
  /** Presses since the last simulation step, however short. */
  private readonly pressed = new Set<string>();
  private wheel = 0;
  private lastWheel = -Infinity;
  private mouseX = 0;
  private mouseY = 0;
  /** Seconds that the view has been turned with keys. */
  private keyLookTime = 0;
  private readonly touch = new TouchControls(() => this.release());
  private keys: Bindings<KeyAction> = DEFAULT_KEYS;
  private device: Device = 'mouse';
  /** Playing without a captured mouse. There is nothing to ask the browser, so this remembers it. */
  private freeActive = false;
  /** Waiting for a new key or button in the settings. */
  private capture: { wantsPad: boolean; finish(code: string | null): void } | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    /** Playing has begun, or has been interrupted. */
    private readonly onActiveChange: (active: boolean) => void,
    private readonly onMuteKey: () => void,
  ) {
    // With a mouse, browsers do the same by themselves.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.freeActive) this.release();
    });
    document.addEventListener('pointerlockchange', () => {
      if (this.freeActive) return;
      this.reset();
      onActiveChange(this.isLocked);
    });
    document.addEventListener('keydown', (event) => {
      if (!this.usesKeys) return;
      // A captured mouse is given back by the browser itself.
      if (event.code === 'Escape' && this.freeActive) this.release();
      if (event.ctrlKey || event.metaKey) return; // Leave browser shortcuts alone.
      if (this.press(event.code, event.repeat)) event.preventDefault();
    });
    document.addEventListener('keyup', (event) => this.held.delete(event.code));
    document.addEventListener('mousemove', (event) => {
      if (!this.isLocked) return;
      this.mouseX += event.movementX;
      this.mouseY += event.movementY;
    });
    // Presses count only while playing, so the click on "Play" never fires.
    document.addEventListener('mousedown', (event) => {
      if (this.usesKeys && this.press(`Mouse${event.button}`)) event.preventDefault();
    });
    document.addEventListener('mouseup', (event) => this.held.delete(`Mouse${event.button}`));
    document.addEventListener('contextmenu', (event) => {
      if (this.isActive) event.preventDefault();
    });
    document.addEventListener('wheel', (event) => {
      if (!this.usesKeys || event.deltaY === 0 || event.timeStamp - this.lastWheel < WHEEL_PAUSE) return;
      this.lastWheel = event.timeStamp;
      this.wheel = Math.sign(event.deltaY);
    });
    // Key releases are not reported while the window is in the background, and controllers are not read.
    window.addEventListener('blur', () => {
      this.reset();
      if (this.freeActive && this.device === 'pad') this.release();
    });
  }

  get isActive(): boolean {
    return this.isLocked || this.freeActive;
  }

  get isTouch(): boolean {
    return this.device === 'touch';
  }

  get isCapturing(): boolean {
    return this.capture !== null;
  }

  /** Has no effect on a match that is being played. */
  setDevice(device: Device): void {
    if (!this.isActive) this.device = device;
  }

  setBindings(keys: Bindings<KeyAction>, pad: Bindings<PadAction>): void {
    this.keys = keys;
    this.pad.setBindings(pad);
  }

  selectWeapon(slot: number): void {
    this.touch.selectWeapon(slot);
  }

  /** Reads the controller. Call once per picture, also in menus. */
  poll(): void {
    const { pad } = this;
    pad.poll();
    if (this.capture) {
      const [code] = pad.fresh;
      if (code) this.capture.finish(this.capture.wantsPad ? code : null);
      return;
    }
    if (!this.isActive || this.isTouch) return;
    const isUnplugged = this.device === 'pad' && pad.id === null;
    if (isUnplugged || pad.isFresh('pause')) this.release();
    else if (pad.isFresh('mute')) this.onMuteKey();
  }

  /**
   * Waits for a new key, a mouse button on `spot`, or a button of the controller.
   * Null if the player has changed their mind.
   */
  captureNext(wantsPad: boolean, spot: Element): Promise<string | null> {
    this.cancelCapture();
    return new Promise((resolve) => {
      const finish = (code: string | null): void => {
        clearTimeout(timer);
        stop();
        this.capture = null;
        resolve(code);
      };
      const timer = setTimeout(() => finish(null), CAPTURE_TIME);
      const stop = captureKey(spot, wantsPad, finish);
      this.capture = { wantsPad, finish };
    });
  }

  cancelCapture(): void {
    this.capture?.finish(null);
  }

  /** With a mouse, this needs a click. Rejects if the browser refuses, e.g. straight after Esc. */
  async begin(): Promise<void> {
    if (this.device === 'mouse') {
      await this.canvas.requestPointerLock();
      return;
    }
    if (this.freeActive) return;
    this.reset();
    this.freeActive = true;
    this.touch.setVisible(this.isTouch);
    document.documentElement.classList.toggle('no-cursor', !this.isTouch);
    this.onActiveChange(true);
    if (this.isTouch) fillScreen();
  }

  /** Back to the menu. */
  release(): void {
    if (!this.freeActive) {
      document.exitPointerLock?.();
      return;
    }
    this.freeActive = false;
    this.reset();
    this.touch.setVisible(false);
    document.documentElement.classList.remove('no-cursor');
    this.onActiveChange(false);
  }

  /**
   * Movement of the view since the last call, in pixels of a mouse. `dt` is the
   * time since then.
   */
  takeLook(dt: number, speeds: LookSpeeds, aimHelp: AimHelp): { x: number; y: number } {
    if (this.usesFingers) {
      const look = this.touch.takeLook();
      const factor = look.x === 0 && look.y === 0 ? 0 : speeds.touch * aimHelp.pointer();
      return { x: look.x * factor, y: look.y * factor };
    }
    const stick = this.pad.takeLook(dt);
    const factor = stick.x === 0 && stick.y === 0 ? 0 : speeds.pad * aimHelp.pad();
    const keys = this.takeKeyLook(dt);
    const [x, y] = [this.mouseX * speeds.mouse + keys.x, this.mouseY * speeds.mouse + keys.y];
    this.mouseX = this.mouseY = 0;
    const pointer = x === 0 && y === 0 ? 0 : aimHelp.pointer();
    return { x: x * pointer + stick.x * factor, y: y * pointer + stick.y * factor };
  }

  /** Movement for one simulation step. A jump press is reported once. */
  takeMove(): MoveInput {
    if (this.usesFingers) return this.touch.takeMove();
    const stick = this.pad.takeMove();
    const forward = Number(this.isHeld('forward')) - Number(this.isHeld('back'));
    const right = Number(this.isHeld('right')) - Number(this.isHeld('left'));
    const byKeys = forward !== 0 || right !== 0;
    return {
      forward: byKeys ? forward : stick.forward,
      right: byKeys ? right : stick.right,
      run: this.isHeld('run') || stick.run,
      jump: this.take('jump') || stick.jump,
    };
  }

  /** Weapon controls for one simulation step. Presses are reported once. */
  takeWeapon(): WeaponInput {
    if (this.usesFingers) return this.touch.takeWeapon();
    const pad = this.pad.takeWeapon();
    const slot = WEAPON_ACTIONS.map((action) => this.take(action)).indexOf(true);
    const cycle = this.wheel || Number(this.take('next')) - Number(this.take('previous'));
    this.wheel = 0;
    return {
      trigger: this.take('use') || this.isHeld('use') || pad.trigger,
      reload: this.take('reload') || pad.reload,
      select: slot < 0 ? pad.select : slot,
      cycle: cycle || pad.cycle,
    };
  }

  private takeKeyLook(dt: number): { x: number; y: number } {
    // Presses shorter than a picture count, too.
    const [left, right, up, down] = (['lookLeft', 'lookRight', 'lookUp', 'lookDown'] as const).map((action) => {
      const pressed = this.take(action);
      return Number(pressed || this.isHeld(action));
    }) as [number, number, number, number];
    const [x, y] = [right - left, down - up];
    if (x === 0 && y === 0) {
      this.keyLookTime = 0;
      return { x: 0, y: 0 };
    }
    const time = Math.min(dt, LONGEST_FRAME);
    const speed = KEY_LOOK.slow + (KEY_LOOK.fast - KEY_LOOK.slow) * Math.min(1, this.keyLookTime / KEY_LOOK.rise);
    this.keyLookTime += time;
    const pixels = (speed * time) / PLAYER_CONFIG.mouseSensitivity;
    return { x: x * pixels, y: y * pixels };
  }

  private get isLocked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  /** Keyboard, mouse buttons and controller work now. */
  private get usesKeys(): boolean {
    return this.isActive && !this.usesFingers;
  }

  private get usesFingers(): boolean {
    return this.freeActive && this.isTouch;
  }

  /** Returns false if the key has no meaning in the game. */
  private press(code: string, repeat = false): boolean {
    if (!Object.values(this.keys).some((codes) => codes.includes(code))) return false;
    this.held.add(code);
    if (repeat) return true;
    this.pressed.add(code);
    if (this.keys.mute.includes(code)) this.onMuteKey();
    return true;
  }

  private isHeld(action: KeyAction): boolean {
    return this.keys[action].some((code) => this.held.has(code));
  }

  /** Whether the action was pressed since the last call. */
  private take(action: KeyAction): boolean {
    let taken = false;
    for (const code of this.keys[action]) taken = this.pressed.delete(code) || taken;
    return taken;
  }

  private reset(): void {
    this.touch.reset();
    this.pad.reset();
    this.held.clear();
    this.pressed.clear();
    this.wheel = 0;
    this.mouseX = this.mouseY = this.keyLookTime = 0;
  }
}

/** More room on small screens. Some browsers refuse, such as those on iPhones, which is no problem. */
function fillScreen(): void {
  if (document.fullscreenElement) return;
  const turn = async (): Promise<void> => {
    await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    // Not known to TypeScript, because only some browsers have it.
    await (screen.orientation as ScreenOrientation & { lock?(to: string): Promise<void> }).lock?.('landscape');
  };
  turn().catch(() => {});
}
