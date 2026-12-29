import { t } from '../i18n/language';
import type { MoveInput } from '../player/PlayerMovement';
import type { WeaponInput } from '../weapons/WeaponManager';
import { stickToMove } from './stick';

/** One pixel of a finger turns the view as far as this many pixels of a mouse. */
const LOOK_FACTOR = 2.4;

/** A finger that began on an element, until it is lifted. */
interface Finger {
  move?(event: PointerEvent): void;
  end?(): void;
}

function part(parent: HTMLElement, className: string, label = ''): HTMLElement {
  const node = document.createElement('div');
  node.className = className;
  node.textContent = label;
  parent.append(node);
  return node;
}

/** Stick, buttons, and dragging to look around. Several fingers work at the same time. */
export class TouchControls {
  private readonly root = document.createElement('div');
  private readonly stick: HTMLElement;
  private readonly knob: HTMLElement;
  private readonly fingers = new Map<number, Finger>();
  private stickMove = stickToMove(0, 0, 1);
  private jumpPressed = false;
  private reloadPressed = false;
  private triggerHeld = false;
  /** Remembers taps shorter than one simulation step. */
  private triggerPressed = false;
  private selected: number | null = null;
  private lookX = 0;
  private lookY = 0;

  constructor(onPause: () => void) {
    const { root } = this;
    root.className = 'touch';
    root.hidden = true;
    const look = part(root, 'touch-look');
    const walk = part(root, 'touch-walk');
    this.stick = part(root, 'touch-stick');
    this.knob = part(this.stick, 'touch-knob');
    this.watch(walk, (event) => this.beginStick(event));
    this.watch(look, (event) => ({ move: this.follow(event) }));

    const fire = this.button('touch-fire', t('Splash|button'), (event) => {
      this.triggerHeld = this.triggerPressed = true;
      // The same finger can aim while it is splashing.
      return { move: this.follow(event), end: () => (this.triggerHeld = false) };
    });
    fire.dataset.main = 'true';
    this.button('touch-jump', t('Jump'), () => {
      this.jumpPressed = true;
      return {};
    });
    this.button('touch-reload', t('Refill'), () => {
      this.reloadPressed = true;
      return {};
    });
    // Only when the tap is completely over. Otherwise its end would press something in the menu.
    this.button('touch-pause', t('Pause'), () => ({})).addEventListener('click', onPause);
    root.addEventListener('contextmenu', (event) => event.preventDefault());
    document.body.append(root);
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
    this.reset();
  }

  selectWeapon(slot: number): void {
    this.selected = slot;
  }

  /** Movement since the last call, in pixels of a mouse. */
  takeLook(): { x: number; y: number } {
    const look = { x: this.lookX * LOOK_FACTOR, y: this.lookY * LOOK_FACTOR };
    this.lookX = this.lookY = 0;
    return look;
  }

  takeMove(): MoveInput {
    const move = { ...this.stickMove, jump: this.jumpPressed };
    this.jumpPressed = false;
    return move;
  }

  takeWeapon(): WeaponInput {
    const input = {
      trigger: this.triggerHeld || this.triggerPressed,
      reload: this.reloadPressed,
      select: this.selected,
      cycle: 0,
    };
    this.triggerPressed = this.reloadPressed = false;
    this.selected = null;
    return input;
  }

  reset(): void {
    this.fingers.clear();
    this.releaseStick();
    this.jumpPressed = this.reloadPressed = this.triggerHeld = this.triggerPressed = false;
    this.selected = null;
    this.lookX = this.lookY = 0;
  }

  private button(className: string, label: string, begin: (event: PointerEvent) => Finger): HTMLElement {
    const node = part(this.root, `touch-button ${className}`, label);
    node.setAttribute('role', 'button');
    this.watch(node, begin);
    return node;
  }

  private watch(node: HTMLElement, begin: (event: PointerEvent) => Finger): void {
    node.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      // The finger may leave the element without letting go.
      node.setPointerCapture(event.pointerId);
      node.classList.add('touch-pressed');
      this.fingers.set(event.pointerId, begin(event));
    });
    node.addEventListener('pointermove', (event) => this.fingers.get(event.pointerId)?.move?.(event));
    const end = (event: PointerEvent): void => {
      node.classList.remove('touch-pressed');
      const finger = this.fingers.get(event.pointerId);
      this.fingers.delete(event.pointerId);
      finger?.end?.();
    };
    node.addEventListener('pointerup', end);
    node.addEventListener('pointercancel', end);
  }

  /** Turns the view while the finger moves. */
  private follow(start: PointerEvent): (event: PointerEvent) => void {
    let { clientX, clientY } = start;
    return (event) => {
      this.lookX += event.clientX - clientX;
      this.lookY += event.clientY - clientY;
      ({ clientX, clientY } = event);
    };
  }

  /** The stick appears where the thumb lands. */
  private beginStick({ clientX, clientY }: PointerEvent): Finger {
    const radius = this.stick.offsetWidth / 2;
    this.stick.style.left = `${clientX}px`;
    this.stick.style.top = `${clientY}px`;
    this.stick.classList.add('touch-stick-held');
    return {
      move: (event) => {
        const [x, y] = [event.clientX - clientX, event.clientY - clientY];
        this.stickMove = stickToMove(x, y, radius);
        const shorter = Math.min(1, radius / Math.max(1, Math.hypot(x, y)));
        this.knob.style.transform = `translate(${x * shorter}px, ${y * shorter}px)`;
      },
      end: () => this.releaseStick(),
    };
  }

  private releaseStick(): void {
    this.stickMove = stickToMove(0, 0, 1);
    this.stick.classList.remove('touch-stick-held');
    this.stick.style.left = this.stick.style.top = this.knob.style.transform = '';
  }
}
