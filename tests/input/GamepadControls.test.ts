import { beforeEach, describe, expect, it } from 'vitest';
import { GamepadControls, stickToLook, type PadState } from '../../src/input/GamepadControls';
import { IDLE, STAND } from '../helpers';

class FakePad implements PadState {
  id = 'Test';
  connected = true;
  axes = [0, 0, 0, 0];
  buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));

  constructor(readonly index = 0) {}

  set(button: number, value: number): void {
    this.buttons[button] = { pressed: value === 1, value };
  }
}

let pads: Array<FakePad | null>;
let pad: FakePad;
let focused: boolean;
let controls: GamepadControls;
const press = (button: number): void => {
  pad.set(button, 1);
  controls.poll();
  pad.set(button, 0);
  controls.poll();
};

beforeEach(() => {
  pad = new FakePad();
  pads = [pad, null];
  focused = true;
  controls = new GamepadControls(() => pads, () => focused);
  controls.poll();
});

describe('the right stick', () => {
  it('ignores small pushes and is precise near the middle', () => {
    expect(stickToLook(0.1, 0.1)).toEqual({ x: 0, y: 0 });
    expect(stickToLook(1, 0).x).toBeCloseTo(200);
    expect(stickToLook(0, -1).y).toBeCloseTo(-130);
    expect(stickToLook(0.575, 0).x).toBeCloseTo(50);
    // Some sticks reach the corners.
    expect(stickToLook(1, 1).x).toBeCloseTo(200 * Math.SQRT1_2);
  });

  it('turns by time, but does not jump after a stall', () => {
    pad.axes = [0, 0, 1, 0];
    controls.poll();
    expect(controls.takeLook(0.02).x * 0.12).toBeCloseTo(4);
    expect(controls.takeLook(5).x * 0.12).toBeCloseTo(20);
  });
});

describe('buttons of the controller', () => {
  it('do nothing while nothing is touched', () => {
    expect(controls.takeMove()).toEqual(STAND);
    expect(controls.takeWeapon()).toEqual(IDLE);
  });

  it('walk with the left stick', () => {
    pad.axes = [0, -1, 0, 0];
    controls.poll();
    expect(controls.takeMove()).toEqual({ forward: 1, right: 0, run: true, jump: false });
  });

  it('remember short presses once', () => {
    press(0);
    expect(controls.takeMove().jump).toBe(true);
    expect(controls.takeMove().jump).toBe(false);
    press(7);
    expect(controls.takeWeapon().trigger).toBe(true);
    expect(controls.takeWeapon().trigger).toBe(false);
    press(4);
    expect(controls.takeWeapon().cycle).toBe(-1);
    press(15);
    expect(controls.takeWeapon().cycle).toBe(1);
  });

  it('count half-pulled triggers, for as long as they are held', () => {
    pad.set(7, 0.2);
    controls.poll();
    expect(controls.takeWeapon().trigger).toBe(false);
    pad.set(7, 0.5);
    controls.poll();
    for (let i = 0; i < 3; i++) expect(controls.takeWeapon().trigger).toBe(true);
  });

  it('do not count while they are still held from the menu', () => {
    pad.set(0, 1);
    pad.set(7, 1);
    controls.poll();
    controls.reset();
    controls.poll();
    expect(controls.takeMove().jump).toBe(false);
    expect(controls.takeWeapon().trigger).toBe(false);
    pad.set(0, 0);
    controls.poll();
    press(0);
    expect(controls.takeMove().jump).toBe(true);
  });

  it('follow the choices of the player', () => {
    controls.setBindings({
      use: ['Pad0'], jump: ['Pad7'], reload: ['Pad2'], next: [], previous: [], weapon1: [], weapon2: [], weapon3: ['Pad3'],
      weapon4: [], weapon5: [], weapon6: [], weapon7: [], weapon8: [], mute: ['Pad8'], pause: ['Pad9'],
    });
    press(7);
    expect(controls.takeMove().jump).toBe(true);
    press(3);
    expect(controls.takeWeapon()).toMatchObject({ trigger: false, select: 2 });
  });

  it('are ignored while the page has no focus', () => {
    focused = false;
    pad.axes = [0, -1, 1, 0];
    pad.set(0, 1);
    controls.poll();
    focused = true;
    pad.axes = [0, 0, 0, 0];
    controls.poll();
    expect(controls.fresh.size).toBe(0);
    expect(controls.takeMove()).toEqual(STAND);
  });

  it('come from the controller that is used', () => {
    const other = new FakePad(1);
    other.id = 'Other';
    pads = [pad, other];
    controls.poll();
    expect(controls.id).toBe('Test');
    other.set(0, 1);
    controls.poll();
    expect(controls.id).toBe('Other');
    expect(controls.takeMove().jump).toBe(true);
    pads = [null, null];
    controls.poll();
    expect(controls.id).toBeNull();
  });
});

describe('directions in menus', () => {
  it('come from the pad or the stick, one at a time', () => {
    expect(controls.direction).toEqual({ x: 0, y: 0 });
    pad.axes = [0.7, 0.9, 0, 0];
    controls.poll();
    expect(controls.direction).toEqual({ x: 0, y: 1 });
    pad.axes = [0, 0, 0, 0];
    pad.set(14, 1);
    controls.poll();
    expect(controls.direction).toEqual({ x: -1, y: 0 });
  });
});
