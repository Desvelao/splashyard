import { beforeEach, describe, expect, it } from 'vitest';
import { PLAYER_CONFIG } from '../../src/game/GameConfig';
import { STEP } from '../../src/game/GameLoop';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { PlayerMovement, type MoveInput } from '../../src/player/PlayerMovement';

const { movement: config, radius, height } = PLAYER_CONFIG;
const NONE: MoveInput = { forward: 0, right: 0, run: false, jump: false };

describe('PlayerMovement', () => {
  let physics: PhysicsWorld;
  let player: PlayerMovement;

  const run = (seconds: number, input: Partial<MoveInput> = {}, yaw = 0): void => {
    for (let i = 0; i < Math.round(seconds / STEP); i++) {
      player.step({ ...NONE, ...input }, yaw, STEP);
      physics.step(STEP);
    }
  };
  const speed = (): number => Math.hypot(player.velocity.x, player.velocity.z);

  beforeEach(async () => {
    physics = await PhysicsWorld.create();
    physics.addBox([100, 1, 100], [0, -0.5, 0]);
    player = new PlayerMovement(physics.createCharacter(radius, height, { x: 0, y: 0.05, z: 0 }), config);
    physics.step(STEP);
    run(0.3);
  });

  it('rests on the ground', () => {
    expect(player.isGrounded).toBe(true);
    expect(player.state).toBe('idle');
    expect(player.position.y).toBeCloseTo(0, 1);
  });

  it.each([
    ['forward', { forward: 1 }, 0, -1],
    ['back', { forward: -1 }, 0, 1],
    ['left', { right: -1 }, -1, 0],
    ['right', { right: 1 }, 1, 0],
  ] as const)('moves %s', (_name, input, x, z) => {
    run(1, input);
    expect(player.position.x / config.walkSpeed).toBeCloseTo(x, 0);
    expect(player.position.z / config.walkSpeed).toBeCloseTo(z, 0);
    expect(Math.hypot(player.position.x, player.position.z)).toBeGreaterThan(4);
  });

  it('moves relative to the view direction', () => {
    run(1, { forward: 1 }, 90);
    expect(player.position.x).toBeLessThan(-3);
    expect(player.position.z).toBeCloseTo(0, 1);
  });

  it('speeds up gradually, then holds walking speed', () => {
    run(STEP, { forward: 1 });
    expect(speed()).toBeGreaterThan(0);
    expect(speed()).toBeLessThan(config.walkSpeed / 2);
    run(0.5, { forward: 1 });
    expect(speed()).toBeCloseTo(config.walkSpeed, 1);
    expect(player.state).toBe('walking');
  });

  it('runs faster, and diagonals are not faster than straight lines', () => {
    run(0.5, { forward: 1, right: 1, run: true });
    expect(speed()).toBeCloseTo(config.runSpeed, 1);
    expect(player.state).toBe('running');
  });

  it('never stalls while walking over flat ground', () => {
    for (let yaw = 1; yaw < 360; yaw += 30) {
      player.teleport({ x: 0, y: 0.05, z: 0 });
      run(0.5, { forward: 1 }, yaw);
      for (let i = 0; i < 200; i++) {
        run(STEP, { forward: 1 }, yaw);
        expect(speed()).toBeGreaterThan(config.walkSpeed * 0.8);
      }
    }
  });

  it('stops after the keys are released', () => {
    run(0.5, { forward: 1 });
    run(0.3);
    expect(speed()).toBe(0);
  });

  it('jumps to the configured height and lands again', () => {
    const start = player.position.y;
    run(STEP, { jump: true });
    expect(player.state).toBe('jumping');
    let peak = 0;
    for (let i = 0; i < 60; i++) {
      run(STEP);
      peak = Math.max(peak, player.position.y - start);
    }
    expect(peak).toBeGreaterThan(config.jumpHeight - 0.1);
    expect(peak).toBeLessThan(config.jumpHeight + 0.05);
    expect(player.isGrounded).toBe(true);
  });

  it('cannot jump again in mid-air', () => {
    run(STEP, { jump: true });
    run(0.2);
    const rising = player.velocity.y;
    run(STEP, { jump: true });
    expect(player.velocity.y).toBeLessThan(rising);
  });

  it('remembers a jump pressed just before landing', () => {
    player.teleport({ x: 0, y: 0.1, z: 0 });
    run(STEP, { jump: true });
    run(0.12);
    expect(player.position.y).toBeGreaterThan(0.1);
  });

  it('allows a jump just after leaving a ledge, but not later', () => {
    physics.addBox([2, 3, 2], [20, 1.5, 0]);
    for (const [delay, works] of [[0.05, true], [0.3, false]] as const) {
      player.teleport({ x: 20, y: 3.05, z: 0 });
      run(0.3);
      for (let i = 0; i < 120 && player.isGrounded; i++) run(STEP, { right: 1 });
      expect(player.isGrounded).toBe(false);
      run(delay, { right: 1 });
      run(STEP, { right: 1, jump: true });
      expect(player.velocity.y > 0).toBe(works);
    }
  });

  it('falls with increasing speed', () => {
    player.teleport({ x: 0, y: 20, z: 0 });
    run(0.5);
    expect(player.state).toBe('falling');
    expect(player.velocity.y).toBeCloseTo(-config.gravity * 0.5, 1);
  });

  it('stops at walls and slides along them', () => {
    physics.addBox([20, 4, 1], [0, 2, -3.5]);
    run(1.5, { forward: 1, run: true });
    expect(player.position.z).toBeGreaterThan(-3 + radius - 0.01);
    expect(speed()).toBeLessThan(0.1);
    run(1, { forward: 1, right: 1 });
    expect(player.position.x).toBeGreaterThan(2);
    expect(player.position.z).toBeGreaterThan(-3 + radius - 0.01);
  });

  it('does not fall through a thin floor at falling speed', () => {
    physics.addBox([4, 0.05, 4], [0, 5, 0]);
    player.teleport({ x: 0, y: 40, z: 0 });
    run(3);
    expect(player.position.y).toBeGreaterThan(5);
  });

  it('bumps its head on a low ceiling', () => {
    physics.addBox([4, 0.2, 4], [0, 2.1, 0]);
    run(0.1);
    run(STEP, { jump: true });
    run(0.15);
    expect(player.position.y + height).toBeLessThan(2.01);
    expect(player.velocity.y).toBeLessThanOrEqual(0);
  });
});
