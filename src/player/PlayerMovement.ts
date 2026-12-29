import type { CharacterBody } from '../physics/PhysicsWorld';
import { DEG_TO_RAD, type Vec3 } from '../utils/MathUtils';
import { movementState, type MovementState } from './PlayerState';
import { slowedBy } from '../combat/slowing';

export interface MovementConfig {
  walkSpeed: number;
  runSpeed: number;
  /** How quickly the player reaches the wanted speed, in m/s². */
  groundAcceleration: number;
  airAcceleration: number;
  gravity: number;
  jumpHeight: number;
  maxFallSpeed: number;
  /** Seconds after leaving a ledge during which a jump still works. */
  coyoteTime: number;
  /** Seconds a jump press is remembered before landing. */
  jumpBuffer: number;
}

export interface MoveInput {
  /** -1 (back) to 1 (forward). */
  forward: number;
  /** -1 (left) to 1 (right). */
  right: number;
  run: boolean;
  /** True only on the step in which jump was pressed. */
  jump: boolean;
}

/** Everything that decides how a character moves next. */
export interface MovementSnapshot {
  position: Vec3;
  velocity: Vec3;
  grounded: boolean;
  running: boolean;
  airTime: number;
  sinceJumpPress: number;
  speedFactor: number;
  slowLeft: number;
  slowFactor: number;
}

/** Walking, running, jumping and falling. Call `step` at a fixed rate. */
export class PlayerMovement {
  readonly velocity: Vec3 = { x: 0, y: 0, z: 0 };
  private grounded = false;
  private running = false;
  /** Share of the normal speed, e.g. less in water. */
  speedFactor = 1;
  private slowLeft = 0;
  private slowFactor = 1;
  private airTime = Infinity;
  private sinceJumpPress = Infinity;

  constructor(
    private readonly body: CharacterBody,
    private readonly config: MovementConfig,
  ) {}

  get position(): Readonly<Vec3> {
    return this.body.position;
  }

  get isGrounded(): boolean {
    return this.grounded;
  }

  get state(): MovementState {
    const speed = Math.hypot(this.velocity.x, this.velocity.z);
    return movementState(this.grounded, this.velocity.y, speed, this.running);
  }

  /** `yaw` is the view direction in degrees; 0 looks along -z. */
  step(input: MoveInput, yaw: number, dt: number): void {
    this.slowLeft = Math.max(0, this.slowLeft - dt);
    this.accelerate(input, yaw, dt);
    this.applyJumpAndGravity(input.jump, dt);

    const { velocity } = this;
    const { moved, grounded } = this.body.move({ x: velocity.x * dt, y: velocity.y * dt, z: velocity.z * dt });

    // Losing speed against walls stops the player from "sticking" when turning away.
    this.limitToActual('x', moved.x / dt);
    this.limitToActual('z', moved.z / dt);

    const rising = velocity.y > 0;
    if (rising && moved.y < velocity.y * dt * 0.5) velocity.y = 0; // Bumped a ceiling.
    this.grounded = grounded && !rising;
    if (this.grounded) {
      velocity.y = 0;
      this.airTime = 0;
    } else {
      this.airTime += dt;
    }
  }

  /** Slows the character down for a while, e.g. by bubbles. */
  slow(factor: number, seconds: number): void {
    ({ factor: this.slowFactor, left: this.slowLeft } = slowedBy({ factor: this.slowFactor, left: this.slowLeft }, factor, seconds));
  }

  save(): MovementSnapshot {
    const { position, velocity, grounded, running, airTime, sinceJumpPress, speedFactor, slowLeft, slowFactor } = this;
    return {
      position: { x: position.x, y: position.y, z: position.z },
      velocity: { ...velocity },
      grounded,
      running,
      airTime,
      sinceJumpPress,
      speedFactor,
      slowLeft,
      slowFactor,
    };
  }

  restore({ position, velocity, ...state }: MovementSnapshot): void {
    this.body.teleport(position);
    Object.assign(this.velocity, velocity);
    Object.assign(this, state);
  }

  /** Throws the character upwards, e.g. from a trampoline. */
  launch(speed: number): void {
    this.velocity.y = speed;
    this.grounded = false;
    this.airTime = Infinity;
  }

  teleport(position: Vec3): void {
    this.body.teleport(position);
    this.velocity.x = this.velocity.y = this.velocity.z = 0;
    this.grounded = false;
    this.slowLeft = 0;
    this.airTime = this.sinceJumpPress = Infinity;
  }

  private accelerate(input: MoveInput, yaw: number, dt: number): void {
    const { config, velocity } = this;
    this.running = input.run;
    // Diagonal input must not be faster than straight input.
    const scale = (this.speedFactor * (this.slowLeft > 0 ? this.slowFactor : 1) * (input.run ? config.runSpeed : config.walkSpeed)) / Math.max(1, Math.hypot(input.forward, input.right));
    const sin = Math.sin(yaw * DEG_TO_RAD);
    const cos = Math.cos(yaw * DEG_TO_RAD);
    const dx = (input.right * cos - input.forward * sin) * scale - velocity.x;
    const dz = (-input.right * sin - input.forward * cos) * scale - velocity.z;

    const difference = Math.hypot(dx, dz);
    const maxChange = (this.grounded ? config.groundAcceleration : config.airAcceleration) * dt;
    const portion = difference > maxChange ? maxChange / difference : 1;
    velocity.x += dx * portion;
    velocity.z += dz * portion;
  }

  private applyJumpAndGravity(jumpPressed: boolean, dt: number): void {
    const { config, velocity } = this;
    this.sinceJumpPress = jumpPressed ? 0 : this.sinceJumpPress + dt;
    if (this.sinceJumpPress <= config.jumpBuffer && this.airTime <= config.coyoteTime) {
      velocity.y = Math.sqrt(2 * config.gravity * config.jumpHeight);
      this.airTime = this.sinceJumpPress = Infinity;
      this.grounded = false;
    }
    // On the ground the physics body snaps down by itself. Pushing it into the
    // floor as well makes Rapier drop the whole movement on some steps.
    if (!this.grounded) velocity.y = Math.max(velocity.y - config.gravity * dt, -config.maxFallSpeed);
  }

  private limitToActual(axis: 'x' | 'z', actual: number): void {
    const wanted = this.velocity[axis];
    this.velocity[axis] = wanted > 0 ? Math.min(wanted, Math.max(0, actual)) : Math.max(wanted, Math.min(0, actual));
  }
}
