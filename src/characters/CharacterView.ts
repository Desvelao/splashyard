import * as pc from 'playcanvas';
import { poseCharacter } from './pose';
import { TEAMS } from '../game/Competitor';
import { createFigure } from '../models/figures/createFigure';
import { attach, setShown, type Figure } from '../models/figures/Figure';
import { createWeapon } from '../models/weapons';
import type { ColorName, VisualStyle } from '../style/VisualStyle';
import { clamp, lerp, springy } from '../utils/MathUtils';
import { PAINT_BLASTER } from '../weapons/weapons/PaintBlaster';
import type { CharacterState } from './CharacterState';

const APPEAR_TIME = 0.5;
/** Seconds of the happy spin with which a soaked character leaves. */
const LEAVE_TIME = 0.9;
const LEAVE_SPIN = 1080;
const LEAVE_HOP = 0.9;
const WOBBLE_TIME = 0.35;
const WEAPON_SCALE = 1.25;
const GONE = 0.0001;

/** Where paint spots sit on the body: position and radius. */
const PAINT_SPOTS: ReadonlyArray<readonly [x: number, y: number, z: number, radius: number]> = [
  [-0.17, 0.74, -0.24, 0.12],
  [0.18, 0.56, -0.24, 0.12],
  [0.26, 0.76, 0.12, 0.14],
  [-0.27, 0.56, 0.12, 0.14],
  [0.05, 0.86, -0.22, 0.1],
];

/** Shows a bot or another player. Reads the state, never changes it. */
export class CharacterView {
  private readonly figure: Figure;
  /** Shown above the head as a warning. */
  private readonly alert = new pc.Entity('alert');
  private readonly weapons: readonly pc.Entity[];
  private readonly paint = new Map<ColorName, pc.Entity>();
  private walked = 0;
  /** Different starting times keep the characters from moving in step. */
  private time = Math.random() * 10;

  /** `batchId` merges the parts of all characters, which saves many draw calls. */
  constructor(
    parent: pc.Entity,
    style: VisualStyle,
    private readonly character: CharacterState,
    batchId: number,
  ) {
    // In team modes the competitor's colour is the team's.
    this.figure = createFigure(style, character.look, character.competitor.color);
    const { root, hands } = this.figure;
    this.weapons = character.weaponModels.map((model) => {
      const holder = new pc.Entity('weapon');
      const weapon = createWeapon(style, model, { detail: true });
      weapon.setLocalScale(WEAPON_SCALE, WEAPON_SCALE, WEAPON_SCALE);
      holder.addChild(weapon);
      hands.addChild(holder);
      return holder;
    });

    attach(this.alert, style.cone(0.09, 0.3, 'toyYellow'), [0, 0.24, 0], { turn: [180, 0, 0] });
    attach(this.alert, style.sphere(0.075, 'toyYellow'), [0, 0, 0]);
    attach(root, this.alert, [0, 2, 0]);

    const colors = new Set<ColorName>([...PAINT_BLASTER.projectileColors, ...TEAMS.map(({ color }) => color)]);
    [...colors].forEach((color, i) => {
      const [x, y, z, radius] = PAINT_SPOTS[i % PAINT_SPOTS.length]!;
      const spot = new pc.Entity('paint');
      spot.addChild(style.sphere(radius, color, { outline: false }));
      this.paint.set(color, this.figure.onBody(spot, [x, y, z]));
    });

    for (const render of root.findComponents('render') as pc.RenderComponent[]) render.batchGroupId = batchId;
    parent.addChild(root);
  }

  destroy(): void {
    this.figure.root.destroy();
  }

  render(alpha: number, frameTime: number): void {
    const { character, figure } = this;
    const { root } = figure;
    const leaving = character.isDown ? Math.min(1, character.sincePhase / LEAVE_TIME) : 0;
    this.time += frameTime;
    if (leaving === 1 || character.isAway) {
      root.setLocalScale(GONE, GONE, GONE);
      return;
    }

    const { position, velocity } = character;
    const speed = character.isDown ? 0 : Math.hypot(velocity.x, velocity.z);
    this.walked += speed * frameTime;
    const mood = character.isDown ? 'cheer' : 'normal';
    figure.apply(poseCharacter({ time: this.time, walked: this.walked, speed, mood, armed: !character.isDown }));

    const hop = LEAVE_HOP * Math.sin(Math.PI * leaving);
    root.setLocalPosition(
      lerp(character.previous.x, position.x, alpha),
      lerp(character.previous.y, position.y, alpha) + hop,
      lerp(character.previous.z, position.z, alpha),
    );
    const wobble = character.sinceHit < WOBBLE_TIME ? Math.sin(character.sinceHit * 45) * (1 - character.sinceHit / WOBBLE_TIME) : 0;
    root.setLocalEulerAngles(0, lerp(character.previousYaw, character.yaw, alpha) + LEAVE_SPIN * leaving ** 2, wobble * 8);
    const appear = springy(clamp(character.sinceSpawn / APPEAR_TIME, 0, 1));
    const size = Math.max(GONE, appear * (1 - leaving ** 3));
    root.setLocalScale(size, size, size);

    this.weapons.forEach((weapon, i) => setShown(weapon, i === character.weaponIndex));
    setShown(this.alert, character.isAttacking);
    this.alert.setLocalPosition(0, 2 + Math.abs(Math.sin(this.time * 7)) * 0.12, 0);
    for (const [color, spot] of this.paint) setShown(spot, character.paint.has(color));
  }
}
