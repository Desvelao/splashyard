import type { Competitor } from '../game/Competitor';
import { HELD_WEAPON, PLAYER_CONFIG } from '../game/GameConfig';
import type { MapConfig } from '../maps/MapConfig';
import type { HitBody, PhysicsWorld } from '../physics/PhysicsWorld';
import type { Vec3 } from '../utils/MathUtils';
import type { Shot } from '../weapons/aiming';
import type { ProjectileManager } from '../weapons/ProjectileManager';
import type { WeaponConfig } from '../weapons/WeaponConfig';
import { WeaponManager, type WeaponInput } from '../weapons/WeaponManager';
import { PLAYER_WEAPONS } from '../weapons/weapons';
import { PlayerController } from './PlayerController';
import type { MoveInput } from './PlayerMovement';
import { useSurroundings } from './surroundings';

/** What a player feels directly. */
export interface PlayerEvents {
  jumped(): void;
  /** From a trampoline. */
  bounced(): void;
  enteredWater(position: Readonly<Vec3>): void;
  /** After a fall. `speed` is in m/s. */
  landed(position: Readonly<Vec3>, speed: number): void;
  weaponFired(weapon: WeaponConfig, shot: Shot): void;
  weaponSwitched(): void;
  reloadStarted(weapon: WeaponConfig): void;
}

/** Whoever is out can walk around and watch, but not shoot. */
const NO_WEAPON: WeaponInput = { trigger: false, reload: false, select: null, cycle: 0 };

/** Slower landings are not reported, in m/s. */
const LANDING_SPEED = 4;

/**
 * One person in the world: movement, view and weapons. The game server and the
 * browser of the player run exactly this code, so both get the same result.
 */
export class PlayerSim {
  readonly controller: PlayerController;
  readonly weapons: WeaponManager;
  readonly body: HitBody;
  /** Whoever carries something can only walk, so that others can catch up. */
  mayRun = true;

  constructor(
    readonly competitor: Competitor,
    private readonly map: MapConfig,
    physics: PhysicsWorld,
    projectiles: ProjectileManager,
    private readonly events: PlayerEvents,
    onOutOfBounds: () => void,
    random: () => number,
    /** Ids. Null for all. */
    allowedWeapons: readonly string[] | null = null,
  ) {
    const { radius, height } = PLAYER_CONFIG;
    this.controller = new PlayerController(physics, map.bounds, PLAYER_CONFIG, onOutOfBounds);
    this.body = physics.createHitBody(radius, height, { x: 0, y: height / 2, z: 0 });
    const shooter = {
      id: competitor.id,
      side: competitor.side,
      bodyId: this.body.id,
      paint: competitor.team?.color,
    };
    this.weapons = new WeaponManager(
      PLAYER_WEAPONS,
      HELD_WEAPON.muzzle,
      shooter,
      projectiles,
      physics.rayCast,
      random,
      allowedWeapons,
    );
  }

  step(move: MoveInput, weaponInput: WeaponInput, dt: number): void {
    const { controller, weapons, events } = this;
    const { movement } = controller;
    const wasJumping = controller.isJumping;
    const fallSpeed = movement.isGrounded ? 0 : -movement.velocity.y;
    controller.step(this.allowed(move), dt);
    if (fallSpeed > LANDING_SPEED && movement.isGrounded) events.landed(movement.position, fallSpeed);
    if (!wasJumping && controller.isJumping) events.jumped();
    const { bounced, enteredWater } = useSurroundings(this.map, movement);
    if (bounced) events.bounced();
    if (enteredWater) events.enteredWater(movement.position);

    const slot = weapons.activeIndex;
    const wasReloading = weapons.active.isReloading;
    if (weapons.step(this.competitor.isOut ? NO_WEAPON : weaponInput, controller.aim, dt) > 0) events.weaponFired(weapons.active.config, weapons.lastShot);
    if (weapons.activeIndex !== slot) events.weaponSwitched();
    else if (!wasReloading && weapons.active.isReloading) events.reloadStarted(weapons.active.config);
  }

  /** Repeats a movement step without weapons or events, to correct a prediction. */
  repeatMove(move: MoveInput, yaw: number, pitch: number, dt: number): void {
    this.controller.camera.set(yaw, pitch);
    this.controller.step(this.allowed(move), dt);
    useSurroundings(this.map, this.controller.movement);
  }

  private allowed(move: MoveInput): MoveInput {
    return this.mayRun ? move : { ...move, run: false };
  }

  updateBody(): void {
    const { x, y, z } = this.controller.movement.position;
    this.body.moveTo({ x, y: y + PLAYER_CONFIG.height / 2, z });
  }

  remove(): void {
    this.body.remove();
    this.controller.remove();
  }
}
