import type * as pc from 'playcanvas';
import type { PlayerConfig } from '../game/GameConfig';
import type { MapConfig } from '../maps/MapConfig';
import type { SpawnPoint } from '../maps/spawns';
import type { CharacterBody, PhysicsWorld } from '../physics/PhysicsWorld';
import { copyVec, lerp, type Vec3 } from '../utils/MathUtils';
import type { Aim } from '../weapons/WeaponManager';
import { PlayerCamera } from './PlayerCamera';
import { PlayerMovement, type MoveInput, type MovementSnapshot } from './PlayerMovement';

/** Connects input, movement and camera, and keeps the player inside the map. */
export class PlayerController {
  readonly movement: PlayerMovement;
  /** Counts how often the player was put somewhere else. */
  spawnCount = 0;
  /** Added to the position of the view, to hide small corrections. */
  readonly viewOffset: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly body: CharacterBody;
  readonly camera: PlayerCamera;
  private readonly previous: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly eye: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(
    physics: PhysicsWorld,
    private readonly bounds: MapConfig['bounds'],
    private readonly config: PlayerConfig,
    private readonly onOutOfBounds: () => void,
  ) {
    this.body = physics.createCharacter(config.radius, config.height, { x: 0, y: 0, z: 0 });
    this.movement = new PlayerMovement(this.body, config.movement);
    this.camera = new PlayerCamera(config.mouseSensitivity);
  }

  get isJumping(): boolean {
    return this.movement.state === 'jumping';
  }

  spawn({ position: [x, y, z], yaw }: SpawnPoint): void {
    this.teleport({ x, y, z });
    this.camera.set(yaw, 0);
    this.spawnCount++;
  }

  teleport(position: Vec3): void {
    this.movement.teleport(position);
    copyVec(this.previous, position);
  }

  /** Continues from a corrected state. */
  restore(state: MovementSnapshot): void {
    this.movement.restore(state);
    copyVec(this.previous, this.movement.position);
  }

  remove(): void {
    this.body.remove();
  }

  /** One fixed simulation step. */
  step(input: MoveInput, dt: number): void {
    copyVec(this.previous, this.movement.position);
    this.movement.step(input, this.camera.yaw, dt);
    if (this.isOutOfBounds()) this.onOutOfBounds();
  }

  /** Where the player is looking from and to, in the simulation. */
  get aim(): Aim {
    const { x, y, z } = this.movement.position;
    return { eye: { x, y: y + this.config.eyeHeight, z }, yaw: this.camera.yaw, pitch: this.camera.pitch };
  }

  /** Places the camera between the last two steps, for smooth motion at any frame rate. */
  render(entity: pc.Entity, alpha: number, eyeOffset: number): void {
    const { eye, previous, viewOffset } = this;
    const { position } = this.movement;
    eye.x = lerp(previous.x, position.x, alpha) + viewOffset.x;
    eye.y = lerp(previous.y, position.y, alpha) + this.config.eyeHeight + eyeOffset + viewOffset.y;
    eye.z = lerp(previous.z, position.z, alpha) + viewOffset.z;
    this.camera.apply(entity, eye);
  }

  private isOutOfBounds(): boolean {
    const { x, y, z } = this.movement.position;
    const { min, max } = this.bounds;
    return x < min[0] || y < min[1] || z < min[2] || x > max[0] || y > max[1] || z > max[2];
  }
}
