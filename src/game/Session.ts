import * as pc from 'playcanvas';
import type { AudioManager } from '../audio/AudioManager';
import type { CharacterState } from '../characters/CharacterState';
import { CharacterView } from '../characters/CharacterView';
import { BlobRenderer } from '../effects/BlobRenderer';
import { FallenDarts, floatingOn } from '../effects/FallenDarts';
import { PaintMarks } from '../effects/PaintMarks';
import { ParticleManager } from '../effects/ParticleManager';
import type { GameModeConfig } from '../game-modes/GameMode';
import { ButterflyView } from '../maps/ButterflyView';
import type { MapConfig } from '../maps/MapConfig';
import { aimCandidates, lookFactor } from '../input/aimHelp';
import { ItemView } from '../items/ItemView';
import { MapManager } from '../maps/MapManager';
import { SwingView } from '../maps/SwingView';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import type { MoveInput } from '../player/PlayerMovement';
import { ViewMotion } from '../player/ViewMotion';
import type { Quality } from '../settings/quality';
import { RingView } from '../ring/RingView';
import { SkyView } from '../sky/SkyView';
import type { ColorName, VisualStyle } from '../style/VisualStyle';
import { TargetView } from '../targets/TargetView';
import { TerritoryView } from '../territory/TerritoryView';
import type { HUD } from '../ui/HUD';
import { HeldWeaponView } from '../weapons/HeldWeaponView';
import type { WeaponInput } from '../weapons/WeaponManager';
import { Feedback } from './Feedback';
import { STEP } from './GameLoop';
import type { WorldView } from './WorldView';
import { MenuStage, type StageSubject } from './MenuStage';

export interface SessionServices {
  app: pc.AppBase;
  style: VisualStyle;
  audio: AudioManager;
  hud: HUD;
  createWorld(map: MapConfig, mode: GameModeConfig, physics: PhysicsWorld, feedback: Feedback): WorldView;
  /** Colour of the player's sleeve. */
  sleeve: ColorName;
  onMatchEnd(): void;
}

/** What the camera shows: the match, a flight around the map, or the stage of the menu. */
export type SessionView = 'match' | 'map' | StageSubject;

const FIELD_OF_VIEW = 70;
/** Flight around the map behind the menu. */
const ORBIT = { radius: 21, height: 12, speed: 4, pitch: -24 };
/** Metres between two footsteps. */
const STEP_LENGTH = 2.3;

/** One map with one game mode: its rules and everything that shows them. Can be thrown away as a whole. */
export class Session {
  readonly world: WorldView;
  readonly particles = new ParticleManager();
  readonly marks = new PaintMarks();
  readonly fallen: FallenDarts;
  readonly stage: MenuStage;
  readonly camera = new pc.Entity('camera');
  private readonly root = new pc.Entity('session');
  private readonly sun: pc.LightComponent;
  private readonly sky: SkyView;
  private readonly motion = new ViewMotion();
  private readonly mapView: MapManager;
  private readonly characterBatch: number;
  private readonly style: VisualStyle;
  private readonly blobs: BlobRenderer;
  private readonly heldWeapon: HeldWeaponView;
  private readonly targets: readonly TargetView[];
  private readonly characters = new Map<CharacterState, CharacterView>();
  private readonly swings: readonly SwingView[];
  private readonly butterflies: readonly ButterflyView[];
  private readonly territory: TerritoryView | null;
  private readonly items: readonly ItemView[];
  private readonly ring: RingView | null;
  private readonly audio: AudioManager;
  private readonly app: pc.AppBase;
  private orbitAngle = 200;
  private sinceFootstep = 0;

  /**
   * Null if it is not wanted any more once everything is ready. A session changes the light and fog
   * of the whole scene, so one that is out of date must never be built.
   */
  static async create(map: MapConfig, mode: GameModeConfig, services: SessionServices, isWanted: () => boolean): Promise<Session | null> {
    const physics = await PhysicsWorld.create();
    if (isWanted()) return new Session(map, mode, services, physics);
    physics.dispose();
    return null;
  }

  private constructor(
    readonly map: MapConfig,
    readonly mode: GameModeConfig,
    { app, style, audio, hud, createWorld, sleeve, onMatchEnd }: SessionServices,
    private readonly physics: PhysicsWorld,
  ) {
    const { root, camera } = this;
    const device = app.graphicsDevice;
    this.app = app;
    this.audio = audio;
    app.root.addChild(root);
    camera.addComponent('camera', { fov: FIELD_OF_VIEW, nearClip: 0.05, farClip: 480 });
    root.addChild(camera);
    this.sun = style.setupScene(app, root, camera, map.lighting);
    this.sky = new SkyView(app, root, style, map.lighting);
    this.mapView = new MapManager(app, style, root, map);

    this.fallen = new FallenDarts(physics.isClear, floatingOn(map.pools ?? [], physics.groundBelow));
    const feedback = new Feedback({
      audio,
      hud,
      particles: this.particles,
      marks: this.marks,
      fallen: this.fallen,
      player: () => this.world.player,
      you: () => this.world.you,
      onMatchEnd,
    });
    this.world = createWorld(map, mode, physics, feedback);

    const { projectiles, weapons, targets, territory } = this.world;
    this.blobs = new BlobRenderer(device, root, style, projectiles, this.particles, this.marks, this.fallen);
    this.heldWeapon = new HeldWeaponView(camera, style, weapons, this.motion, sleeve);
    this.targets = targets.targets.map((target) => new TargetView(root, style, target));
    this.style = style;
    this.characterBatch = app.batcher.addGroup('characters', true, 100).id;
    this.updateCharacters();
    this.swings = (map.swings ?? []).map((swing) => new SwingView(root, style, swing));
    this.butterflies = (map.butterflies ?? []).map((home, i) => new ButterflyView(root, style, home, i));
    this.territory = territory && new TerritoryView(device, root, style, territory);
    this.items = (this.world.items?.items ?? []).map((item) => new ItemView(root, style, item));
    this.ring = this.world.ring && new RingView(device, root, style, this.world.ring, this.particles, audio);
    this.stage = new MenuStage(root, style);
  }

  /** How much to slow down the view, from 0.5 to 1. */
  get aimHelp(): number {
    return lookFactor(this.world.player.aim, aimCandidates(this.world), this.physics.isClear);
  }

  showWeaponLevels(shown: boolean): void {
    this.heldWeapon.showWeaponLevels(shown);
    this.stage.showWeaponLevels(shown);
  }

  setQuality({ shadowResolution, particles, scenery }: Quality): void {
    this.sun.castShadows = shadowResolution > 0;
    if (shadowResolution > 0) {
      this.sun.shadowResolution = Math.min(shadowResolution, this.app.graphicsDevice.maxTextureSize);
    }
    this.particles.density = particles;
    this.sky.setClouds(scenery);
    for (const butterfly of this.butterflies) butterfly.setVisible(scenery);
  }

  restart(): void {
    this.world.reset();
    this.particles.clear();
    this.marks.clear();
    this.fallen.clear();
    this.motion.reset();
  }

  step(move: MoveInput, weapon: WeaponInput, dt: number): void {
    this.world.step(move, weapon, dt);
    const { match, you, player } = this.world;
    if (match.phase === 'running') this.ring?.step(you.isOut ? null : player.movement.position, dt);
    this.particles.step(dt);
    this.marks.step(dt);
    this.fallen.step(dt);
  }

  /** While a menu is open in a match with others. */
  rest(dt: number): void {
    this.world.rest?.(dt);
    this.particles.step(dt);
    this.marks.step(dt);
    this.fallen.step(dt);
  }

  /**
   * `alpha` is the position between the last two steps. `frameTime` is 0 while
   * paused. `lively` turns on camera and weapon sway. With `calm`, the camera
   * of the menu stands still.
   */
  render(view: SessionView, alpha: number, frameTime: number, lively: boolean, calm: boolean): void {
    const secondsBack = (1 - alpha) * STEP;
    this.world.frame?.(frameTime);
    this.heldWeapon.setVisible(view === 'match' && !this.world.you.isOut);
    if (view === 'match' || view === 'map') {
      this.stage.hide();
      this.camera.camera!.fov = FIELD_OF_VIEW;
    }
    if (view === 'match') {
      this.renderPlayer(alpha, frameTime, lively && !calm);
    } else if (view === 'map') {
      this.orbit(calm ? 0 : frameTime);
    } else {
      this.stage.render(this.camera, view, frameTime, calm);
    }
    this.sky.render(this.camera, frameTime);
    this.blobs.render(secondsBack);
    for (const target of this.targets) target.render(secondsBack);
    this.updateCharacters();
    for (const character of this.characters.values()) character.render(alpha, frameTime);
    for (const swing of this.swings) swing.render(frameTime);
    for (const butterfly of this.butterflies) butterfly.render(frameTime);
    this.territory?.render(frameTime);
    this.ring?.render(view === 'match');
    for (const item of this.items) item.render(this.world.characters, this.world.you.id, alpha, frameTime);
  }

  dispose(): void {
    this.mapView.dispose();
    this.app.batcher.removeGroup(this.characterBatch);
    this.blobs.dispose();
    this.territory?.dispose();
    this.ring?.dispose();
    this.sky.dispose();
    this.root.destroy();
    this.physics.dispose();
  }

  /** People can come and go during a match. */
  private updateCharacters(): void {
    const { characters } = this.world;
    for (const [state, view] of this.characters) {
      if (characters.includes(state)) continue;
      view.destroy();
      this.characters.delete(state);
    }
    for (const state of characters) {
      if (this.characters.has(state)) continue;
      this.characters.set(state, new CharacterView(this.root, this.style, state, this.characterBatch));
    }
  }

  private renderPlayer(alpha: number, frameTime: number, lively: boolean): void {
    const { movement, camera } = this.world.player;
    const { position, velocity, isGrounded } = movement;
    const speed = Math.hypot(velocity.x, velocity.z);
    this.motion.update(
      {
        height: position.y,
        grounded: isGrounded,
        speed,
        verticalSpeed: velocity.y,
        yaw: camera.yaw,
        pitch: camera.pitch,
      },
      lively,
      frameTime,
    );
    this.world.player.render(this.camera, alpha, this.motion.eyeOffset);
    this.heldWeapon.render();

    if (!isGrounded || speed < 1) return;
    this.sinceFootstep += speed * frameTime;
    if (this.sinceFootstep < STEP_LENGTH) return;
    this.sinceFootstep = 0;
    this.audio.play('step', { volume: 0.35, pitch: 0.85 + Math.random() * 0.3 });
  }

  private orbit(frameTime: number): void {
    this.orbitAngle += ORBIT.speed * frameTime;
    const angle = this.orbitAngle * pc.math.DEG_TO_RAD;
    this.camera.setPosition(Math.sin(angle) * ORBIT.radius, ORBIT.height, Math.cos(angle) * ORBIT.radius);
    this.camera.setEulerAngles(ORBIT.pitch, this.orbitAngle, 0);
  }
}
