import { t } from '../i18n/language';
import { MENU_PAD } from '../input/bindings';
import type { GamepadControls } from '../input/GamepadControls';

/** Seconds until a held direction repeats, and between repeats. */
const FIRST_PAUSE = 0.4;
const NEXT_PAUSE = 0.12;
/** Pixels by which neighbours may overlap, because the focused button is a little larger. */
const OVERLAP = 8;

export interface NavigatedMenu {
  /** The part of the page that is shown. */
  readonly currentScreen: HTMLElement;
  /** Like Esc. */
  pressBack(): void;
  /** Goes on with a match that is paused. */
  pressResume(): void;
  notify(message: string): void;
}

type Control = HTMLButtonElement | HTMLInputElement;

export interface Spot {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** How far `to` is away in a direction, or null if it is not there. Things in the same row or column come first. */
export function distanceTowards(from: Spot, to: Spot, { x, y }: { x: number; y: number }): number | null {
  // Seen along the direction, and across it.
  const along = (spot: Spot): [number, number] =>
    x > 0 ? [spot.left, spot.right] : x < 0 ? [-spot.right, -spot.left] : y > 0 ? [spot.top, spot.bottom] : [-spot.bottom, -spot.top];
  const across = (spot: Spot): [number, number] => (x !== 0 ? [spot.top, spot.bottom] : [spot.left, spot.right]);
  const ahead = along(to)[0] - along(from)[1];
  if (ahead < -OVERLAP || along(to)[0] <= along(from)[0]) return null;
  const [a, b] = [across(from), across(to)];
  const beside = Math.max(0, b[0] - a[1], a[0] - b[1]);
  const middles = Math.abs(a[0] + a[1] - b[0] - b[1]) / 2;
  return Math.max(0, ahead) + beside * 2 + middles * 0.2;
}

/** Lets a controller move the focus of the browser through the menus. */
export class MenuNavigator {
  private last = { x: 0, y: 0 };
  private untilRepeat = 0;

  constructor(private readonly menu: NavigatedMenu) {}

  /** Call for every picture in which a menu is used with the controller. */
  update(pad: Pick<GamepadControls, 'direction' | 'fresh'>, dt: number): void {
    const { menu } = this;
    const direction = this.takeDirection(pad.direction, dt);
    if (pad.fresh.has(MENU_PAD.back)) menu.pressBack();
    else if (pad.fresh.has(MENU_PAD.resume)) menu.pressResume();
    const controls = this.findControls();
    const focused = controls.find((one) => one === document.activeElement);
    if (!focused) {
      // Another screen, or the button has disappeared.
      const first = controls.find((one) => one.matches('.button-main')) ?? controls[0];
      if (first) focus(first);
      return;
    }
    if (pad.fresh.has(MENU_PAD.press)) this.press(focused);
    else if (direction.x !== 0 && focused.type === 'range') slide(focused as HTMLInputElement, direction.x);
    else if (direction.x !== 0 || direction.y !== 0) this.move(focused, controls, direction);
  }

  private findControls(): Control[] {
    const all = this.menu.currentScreen.querySelectorAll<Control>('button, input');
    return [...all].filter((one) => !one.disabled && one.getClientRects().length > 0);
  }

  private press(control: Control): void {
    if (control instanceof HTMLInputElement && ['text', 'password'].includes(control.type)) {
      this.menu.notify(t('Please use the keyboard to type.'));
    } else if (control.type !== 'range') control.click();
  }

  private move(from: Control, controls: readonly Control[], direction: { x: number; y: number }): void {
    const start = from.getBoundingClientRect();
    let best: Control | null = null;
    let shortest = Infinity;
    for (const one of controls) {
      const distance = one === from ? null : distanceTowards(start, one.getBoundingClientRect(), direction);
      if (distance === null || distance >= shortest) continue;
      shortest = distance;
      best = one;
    }
    if (best) focus(best);
  }

  /** The direction when it is first pushed, then again and again while it is held. */
  private takeDirection(now: { x: number; y: number }, dt: number): { x: number; y: number } {
    const isNew = now.x !== this.last.x || now.y !== this.last.y;
    this.last = now;
    this.untilRepeat = isNew ? FIRST_PAUSE : this.untilRepeat - dt;
    if (isNew) return now;
    if (this.untilRepeat > 0) return { x: 0, y: 0 };
    this.untilRepeat = NEXT_PAUSE;
    return now;
  }
}

function focus(control: Control): void {
  control.focus({ preventScroll: true });
  control.scrollIntoView({ block: 'nearest' });
}

function slide(slider: HTMLInputElement, direction: number): void {
  if (direction > 0) slider.stepUp();
  else slider.stepDown();
  slider.dispatchEvent(new Event('input', { bubbles: true }));
}
