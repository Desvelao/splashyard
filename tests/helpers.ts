import type { BotConfig } from '../src/bots/BotConfig';
import { GameWorld, type GameEvents } from '../src/game/GameWorld';
import type { GameModeConfig } from '../src/game-modes/GameMode';
import { STEP } from '../src/game/GameLoop';
import type { MapConfig } from '../src/maps/MapConfig';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import type { MoveInput } from '../src/player/PlayerMovement';
import type { WeaponInput } from '../src/weapons/WeaponManager';

export const STAND: MoveInput = { forward: 0, right: 0, run: false, jump: false };
export const IDLE: WeaponInput = { trigger: false, reload: false, select: null, cycle: 0 };

/** Repeatable random numbers (mulberry32). */
export function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface TestGame {
  world: GameWorld;
  /** Names of all events so far. */
  log: string[];
  count(name: string): number;
  run(seconds: number, move?: Partial<MoveInput>, weapon?: Partial<WeaponInput>, each?: () => void): void;
}

export async function createGame(
  map: MapConfig,
  mode: GameModeConfig,
  options: { bots?: number; matchSeconds?: number; seed?: number; startWeapon?: string; botConfig?: BotConfig; weapons?: readonly string[]; hitZones?: boolean } = {},
): Promise<TestGame> {
  const log: string[] = [];
  const events = new Proxy({} as GameEvents, { get: (_, name) => () => void log.push(String(name)) });
  const { bots = null, matchSeconds = null, seed = 7, startWeapon, botConfig, weapons, hitZones } = options;
  const world = new GameWorld(
    map,
    // Tests skip the countdown before the match.
    { ...mode, introSeconds: 0 },
    await PhysicsWorld.create(),
    events,
    { bots, matchSeconds, startWeapon, botConfig, weapons, hitZones },
    seeded(seed),
  );
  return {
    world,
    log,
    count: (name) => log.filter((entry) => entry === name).length,
    run(seconds, move = {}, weapon = {}, each = () => {}) {
      for (let i = 0; i < Math.round(seconds / STEP); i++) {
        world.step({ ...STAND, ...move }, { ...IDLE, ...weapon }, STEP);
        each();
      }
    },
  };
}
