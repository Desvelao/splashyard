import type { TeamId } from '../game/Competitor';
import type { SpawnPoint } from './spawns';
import type { AmbienceConfig } from '../audio/ambience';
import type { ColorName, SceneLighting } from '../style/VisualStyle';
import type { TargetPlacement } from '../targets/TargetConfig';
import type { ZoneConfig } from '../territory/Territory';
import type { Triple } from '../utils/MathUtils';

interface PieceBase {
  /** Centre of the piece. */
  position: Triple;
  /** Euler angles in degrees. */
  rotation?: Triple;
  color: ColorName;
  /** False for decoration that everything passes through; 'shots' for boxes that only stop shots, like water. */
  solid?: boolean | 'shots';
  /** Stands on a surface; see ShapeOptions. */
  grounded?: boolean;
  outline?: boolean;
  sharp?: boolean;
  /** Use this for things of which there are many; see ShapeOptions. */
  small?: boolean;
}

export type MapPiece =
  | (PieceBase & { shape: 'box'; size: Triple })
  | (PieceBase & { shape: 'cylinder'; radius: number; height: number })
  | (PieceBase & { shape: 'sphere'; radius: number })
  | (PieceBase & { shape: 'cone'; radius: number; height: number });

export interface Pool {
  /** Corners: x and z. */
  min: readonly [x: number, z: number];
  max: readonly [x: number, z: number];
  /** Height of the water. */
  surface: number;
}

export interface Trampoline {
  /** Middle of the bouncing surface. */
  position: Triple;
  radius: number;
  /** Height of a bounce in metres. */
  height: number;
}

/** A seat that swings along x. Decoration only. */
export interface Swing {
  /** Where the ropes are tied. */
  position: Triple;
  length: number;
  color: ColorName;
}

/** A map as plain data. Visuals and colliders are both built from it. */
export interface MapConfig {
  id: string;
  name: string;
  description: string;
  /** At least three for each team. Practice always starts at the first one. */
  spawns: readonly SpawnPoint[];
  /** Areas for Territory Control. */
  zones: readonly ZoneConfig[];
  /** Where the flags stand, which is also the base of each team. On the ground, where bots can go. */
  flags: Readonly<Record<TeamId, Triple>>;
  /** Where the golden duck waits, equally far from both bases. */
  duck: Triple;
  /** Water to wade through, which slows the player. */
  pools?: readonly Pool[];
  trampolines?: readonly Trampoline[];
  swings?: readonly Swing[];
  /** Leaving this box returns the player to a spawn point. */
  bounds: { min: Triple; max: Triple };
  lighting: SceneLighting;
  ambience: AmbienceConfig;
  /** Places around which butterflies fly: x and z. */
  butterflies?: ReadonlyArray<readonly [x: number, z: number]>;
  pieces: readonly MapPiece[];
  targets: readonly TargetPlacement[];
  /** Points on the ground between which bots wander. Links are found automatically. */
  waypoints: readonly Triple[];
  /**
   * Waypoints where bots like to meet. On a big map, bots with nothing to do then walk
   * from place to place, half of the time to one of these, instead of from point to point.
   */
  meetingPoints?: readonly Triple[];
  /** Invisible walls for players. Projectiles pass through. */
  barriers: ReadonlyArray<{ position: Triple; size: Triple }>;
}
