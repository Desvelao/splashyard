import * as pc from 'playcanvas';
import type { CharacterLook } from '../characters/CharacterLook';
import { poseCharacter, type Mood } from '../characters/pose';
import { createFigure } from '../models/figures/createFigure';
import { attach, type Figure } from '../models/figures/Figure';
import { createWeapon, showLevels } from '../models/weapons';
import type { VisualStyle } from '../style/VisualStyle';

/** High above the map, so that only the sky is behind it. */
const HEIGHT = 120;
/** A long lens shows characters without distortion. */
const FIELD_OF_VIEW = 30;
const CAMERA_DISTANCE = 6.4;
const CAMERA_HEIGHT = 1.45;
/** Horizontal place of the character: 0 is the middle, 1 the right edge. */
const SCREEN_PLACE = 0.5;
const TURN_SPEED = 28;
/** Shows a weapon from the side. */
const CALM_ANGLE = 60;
const WEAPON_SCALE = 3.4;
/** Seconds of waving after the look has changed. */
const GREETING_TIME = 1.8;

export type StageSubject = 'character' | 'weapon' | 'results';

/** A small platform in the sky that shows the player's character or a weapon next to the menu. */
export class MenuStage {
  private readonly root = new pc.Entity('stage');
  private readonly weaponStand = new pc.Entity('weapon-stand');
  private figure: Figure | null = null;
  private weapon: pc.Entity | null = null;
  private weaponModel = '';
  private weaponLevels = true;
  private look = '';
  private time = 0;
  private sinceChange = Infinity;

  constructor(
    parent: pc.Entity,
    private readonly style: VisualStyle,
  ) {
    attach(parent, this.root, [0, HEIGHT, 0]);
    attach(this.root, style.cylinder(0.95, 0.16, 'toyYellow'), [0, -0.08, 0]);
    attach(this.root, style.cylinder(1.1, 0.14, 'toyRed'), [0, -0.22, 0]);
    for (const [x, y, z, radius] of [
      [-1, -0.62, 0.3, 0.42], [-0.35, -0.72, 0.75, 0.5], [0.45, -0.7, 0.7, 0.46], [1.05, -0.6, 0.2, 0.4], [0, -0.75, -0.4, 0.6],
    ] as const) {
      attach(this.root, style.sphere(radius, 'white'), [x, y, z]);
    }
    attach(this.root, this.weaponStand, [0, 1, 0]);
    this.root.enabled = false;
  }

  setLook(look: CharacterLook): void {
    const key = JSON.stringify(look);
    if (key === this.look) return;
    if (this.look) this.sinceChange = 0;
    this.look = key;
    this.figure?.root.destroy();
    this.figure = createFigure(this.style, look);
    this.root.addChild(this.figure.root);
  }

  setWeapon(model: string): void {
    if (model === this.weaponModel) return;
    this.weaponModel = model;
    this.weapon?.destroy();
    // Thin edges, because the model is enlarged.
    this.weapon = createWeapon(this.style, model, { held: true });
    this.weapon.setLocalScale(WEAPON_SCALE, WEAPON_SCALE, WEAPON_SCALE);
    this.weaponStand.addChild(this.weapon);
    this.showWeaponLevels(this.weaponLevels);
  }

  /** Whether weapons show how much is left, also for weapons that are shown later. */
  showWeaponLevels(shown: boolean): void {
    this.weaponLevels = shown;
    if (this.weapon) showLevels(this.weapon, shown);
  }

  hide(): void {
    this.root.enabled = false;
  }

  /** Shows the subject and moves the camera in front of it. With `calm`, nothing moves. */
  render(camera: pc.Entity, subject: StageSubject, frameTime: number, calm: boolean): void {
    this.root.enabled = true;
    if (!calm) this.time += frameTime;
    this.sinceChange += frameTime;
    const showWeapon = subject === 'weapon';
    this.weaponStand.enabled = showWeapon;
    this.weaponStand.setLocalPosition(0, 1.05 + Math.sin(this.time * 1.5) * 0.05, 0);
    this.weaponStand.setLocalEulerAngles(8, calm ? CALM_ANGLE : this.time * TURN_SPEED, 0);

    if (this.figure) {
      this.figure.root.enabled = !showWeapon;
      const greeting = !calm && this.sinceChange < GREETING_TIME;
      const mood: Mood = subject === 'results' ? 'cheer' : greeting ? 'wave' : 'normal';
      this.figure.apply(poseCharacter({ time: this.time, walked: 0, speed: 0, mood, armed: false }));
      // Turns around slowly, but faces the player for a greeting or a cheer.
      const turn = mood === 'normal' ? (calm ? 0 : Math.sin(this.time * 0.5) * 50) : 8;
      this.figure.root.setLocalEulerAngles(0, 180 + turn, 0);
    }

    camera.camera!.fov = FIELD_OF_VIEW;
    const halfWidth = Math.tan((FIELD_OF_VIEW * pc.math.DEG_TO_RAD) / 2) * CAMERA_DISTANCE * camera.camera!.aspectRatio;
    camera.setPosition(-halfWidth * SCREEN_PLACE, HEIGHT + CAMERA_HEIGHT, CAMERA_DISTANCE);
    camera.setEulerAngles(-6, 0, 0);
  }
}
