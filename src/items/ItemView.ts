import * as pc from 'playcanvas';
import type { CharacterState } from '../characters/CharacterState';
import { TEAMS } from '../game/Competitor';
import { createDuck, place } from '../models/toys';
import type { ColorName, VisualStyle } from '../style/VisualStyle';
import { lerp } from '../utils/MathUtils';
import type { CarriedItem } from './CarriedItems';

/** Metres above the feet of whoever carries it. */
const CARRIED: Record<CarriedItem['kind'], number> = { flag: 1.5, duck: 2.05 };
const DUCK_SIZE = 0.75;
const TURN_SPEED = 60;

/** Origin at the foot of the pole. */
function createFlag(style: VisualStyle, color: ColorName): pc.Entity {
  const root = new pc.Entity('flag');
  place(root, style.cylinder(0.05, 2, 'white'), 0, 1, 0);
  place(root, style.sphere(0.1, 'toyYellow'), 0, 2.05, 0);
  place(root, style.box([0.95, 0.6, 0.06], color), 0.52, 1.65, 0);
  // Like the symbols of the teams, a ball or a triangle.
  const symbol = color === 'toyBlue' ? style.sphere(0.15, 'white', { outline: false }) : style.cone(0.17, 0.3, 'white', { outline: false });
  place(root, symbol, 0.52, 1.65, 0).setLocalScale(1, 1, 0.5);
  return root;
}

/** Shows a flag or the golden duck, where it stands or above whoever carries it, and the place it belongs to. */
export class ItemView {
  private readonly root = new pc.Entity('item');
  /** Points down at it, to find it from far away. */
  private readonly pointer: pc.Entity;
  private time = 0;

  constructor(
    parent: pc.Entity,
    style: VisualStyle,
    private readonly item: CarriedItem,
  ) {
    const color = TEAMS.find(({ id }) => id === item.team)?.color ?? 'toyYellow';
    const home = place(parent, new pc.Entity('item-home'), item.home.x, item.home.y, item.home.z);
    place(home, style.cylinder(1.1, 0.04, color, { grounded: true }), 0, 0.1, 0);
    place(home, style.cylinder(0.8, 0.04, 'white', { outline: false }), 0, 0.115, 0);

    if (item.kind === 'flag') this.root.addChild(createFlag(style, color));
    else place(this.root, createDuck(style), 0, 0, 0).setLocalScale(DUCK_SIZE, DUCK_SIZE, DUCK_SIZE);
    this.pointer = place(this.root, style.cone(0.25, 0.5, color), 0, 0, 0);
    this.pointer.setLocalEulerAngles(180, 0, 0);
    parent.addChild(this.root);
  }

  /** `you` is the id of the player, who does not see what is above the own head. */
  render(characters: readonly CharacterState[], you: string, alpha: number, frameTime: number): void {
    const { item, root } = this;
    this.time += frameTime;
    root.enabled = item.carrier !== you;
    const top = item.kind === 'flag' ? 2.8 : 1.4;
    this.pointer.setLocalPosition(0, top + Math.sin(this.time * 3) * 0.12, 0);

    const carrier = item.carrier === null ? undefined : characters.find(({ competitor }) => competitor.id === item.carrier);
    if (carrier) {
      const { previous, position } = carrier;
      root.setLocalPosition(
        lerp(previous.x, position.x, alpha),
        lerp(previous.y, position.y, alpha) + CARRIED[item.kind],
        lerp(previous.z, position.z, alpha),
      );
      // A flag waves behind, a duck looks ahead.
      root.setLocalEulerAngles(0, lerp(carrier.previousYaw, carrier.yaw, alpha) + (item.kind === 'flag' ? -90 : 180), 0);
      return;
    }
    const { x, y, z } = item.position;
    root.setLocalPosition(x, y + 0.13, z);
    root.setLocalEulerAngles(0, item.kind === 'duck' ? this.time * TURN_SPEED : Math.sin(this.time) * 15, 0);
  }
}
