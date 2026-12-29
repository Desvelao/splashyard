import { APP_ID } from '../app';
import type { BotLevel } from '../bots/BotConfig';
import type { CharacterLook } from '../characters/CharacterLook';
import type { TeamId } from '../game/Competitor';
import type { MatchPhase } from '../game/Match';
import { GAME_MODES } from '../game-modes/modes';
import type { GameModeConfig } from '../game-modes/GameMode';
import type { ItemChange, ItemState } from '../items/CarriedItems';
import type { MovementSnapshot } from '../player/PlayerMovement';
import type { ColorName } from '../style/VisualStyle';
import type { WeaponChoice, WeaponRules } from '../weapons/weaponRules';
import type { TargetState } from '../targets/Target';
import type { Triple } from '../utils/MathUtils';
import type { Reward } from './accounts';
import type { PlayerName } from './names';

/**
 * Everything that the browser and the game server say to each other. Browsers
 * send only wishes: pressed keys, view direction, and choices in the room. The
 * server decides about positions, hits and points.
 */

/** Goes up when old and new programs cannot play together. */
export const PROTOCOL_VERSION = 11;
export const ROOM_NAME = APP_ID;
/** Path of the game server on the website. */
export const SERVER_PATH = '/multiplayer';

export const ONLINE = {
  maxPlayers: 8,
  maxTeamSize: 4,
  /** Bots fill up each team to this many. Without teams, the game decides. */
  fillTeamTo: 3,
  introSeconds: 6,
  minutes: [3, 5, 10] as const,
  /** Simulation steps between two snapshots; 3 means 20 per second. */
  stepsPerSnapshot: 3,
  /** Simulation steps between two input packets; 2 means 30 per second. */
  stepsPerPacket: 2,
  /** Seconds in which a lost player can come back. */
  reconnectSeconds: 60,
};

/** Games for several people. */
export const ONLINE_MODES: readonly GameModeConfig[] = GAME_MODES.filter(({ online }) => online);

// From the browser to the server

export interface JoinOptions {
  version: number;
  /** From the account. Null for guests, if the server allows them. */
  ticket: string | null;
  /** Name and look only count for guests; for others the server knows them. */
  name: PlayerName;
  look: CharacterLook;
}

/**
 * The input of one simulation step: pressed keys as bits, view direction in
 * degrees, chosen weapon slot or -1, and weapon change by wheel.
 */
export type InputFrame = [keys: number, yaw: number, pitch: number, select: number, cycle: number];

export interface InputPacket {
  /** Number of the first frame. Frames are numbered without gaps. */
  first: number;
  frames: InputFrame[];
}

export const KEYS = { forward: 1, back: 2, right: 4, left: 8, run: 16, jump: 32, trigger: 64, reload: 128, showsTanks: 256 };
export const MAX_FRAMES_PER_PACKET = 30;

export interface RoomConfig {
  map: string;
  mode: string;
  minutes: number;
  /** Null fills up the match as usual. Never more than `ONLINE.maxPlayers` together with the people. */
  botCount: number | null;
  botLevel: BotLevel;
  weapons: WeaponChoice;
  /** Direct hits depend on where they land. */
  hitZones: boolean;
}

export interface ClientMessages {
  input: InputPacket;
  /** The rest can only be used in the room, not during a match. */
  profile: { name: PlayerName; look: CharacterLook };
  team: null;
  /** Asks the host to remove someone. */
  report: string;
  // Only for the host:
  configure: RoomConfig;
  start: null;
  lock: boolean;
  remove: string;
}

// From the server to the browser

export interface RoomMember {
  id: string;
  name: string;
  look: CharacterLook;
  team: TeamId;
  /** Lost the connection and may come back. */
  away: boolean;
  /** You have asked the host to remove this person. */
  reported: boolean;
  /** How many people have asked for that. Only the host is told. */
  reports: number;
}

export interface RoomInfo {
  code: string;
  you: string;
  host: string;
  /** The host has locked the room. A full room takes nobody either way. */
  locked: boolean;
  /** A match is running. */
  playing: boolean;
  config: RoomConfig;
  /** What the host can choose from. */
  weaponRules: WeaponRules;
  members: RoomMember[];
}

export interface RosterEntry {
  id: string;
  name: string;
  color: ColorName;
  team: TeamId | null;
  look: CharacterLook;
  bot: boolean;
  /** Only watches; see Competitor. */
  out: boolean;
}

export interface MatchInfo {
  /** Different for every match in a room. */
  match: number;
  map: string;
  mode: string;
  you: string;
  seconds: number;
  /** Ids of the weapons that people may use. */
  weapons: readonly string[];
  roster: RosterEntry[];
  /** Makes the spread of your shots the same on both sides. */
  seed: number;
  /** Number of your next input frame. */
  nextFrame: number;
  /** Owner of every tile. */
  tiles: Array<TeamId | null>;
  /** Flags or the golden duck. */
  items: ItemState[];
  /** Balloons and ducks at the moment `tick`, in simulation steps since the match was created. */
  targets: TargetState[];
  tick: number;
}

export const FLAGS = { down: 1, away: 2, attacking: 4 };

export type CharacterSnapshot = [
  id: string,
  x: number,
  y: number,
  z: number,
  yaw: number,
  velocityX: number,
  velocityZ: number,
  flags: number,
  weapon: number,
];

export type NetEvent =
  | { type: 'shot'; by: string; weapon: string; origin: Triple; velocity: Triple; color: ColorName; charge: number }
  /** `level` is how wet it is now, from 0 to 1. */
  | { type: 'hit'; who: string; by: string; level: number; paint?: ColorName }
  /** `by` is null if it was the rain. */
  | { type: 'soaked'; who: string; by: string | null; points: number }
  | { type: 'warned'; bot: string; target: string }
  /** Balloons and ducks have numbers. `level` is as for a hit. */
  | { type: 'targetHit'; target: number; by: string; level: number }
  | { type: 'targetDown'; target: number; by: string }
  | { type: 'item'; change: ItemChange; item: string; by: string | null };

export interface OwnSnapshot {
  /** Last input frame that the server has used. */
  frame: number;
  /** Goes up when the server puts you somewhere else. */
  spawns: number;
  yaw: number;
  movement: MovementSnapshot;
  weapon: [slot: number, ammo: number, reloadLeft: number];
  wetness: number;
  protected: boolean;
}

export interface MatchSnapshot {
  match: number;
  /** Simulation steps since the match was created. */
  tick: number;
  phase: MatchPhase;
  secondsLeft: number;
  introLeft: number;
  characters: CharacterSnapshot[];
  events: NetEvent[];
  own: OwnSnapshot | null;
  /** Only what has changed: number of the tile and its owner. */
  tiles: Array<[tile: number, owner: TeamId | null]>;
  /** All of them, if one has changed hands. */
  items?: ItemState[];
  /** The dry circle, in games that have one. */
  ring?: Triple;
  /** Balloons and ducks that were hit, went down or came back. */
  targets?: TargetState[];
  /** Only if something has changed. */
  scores?: MatchScores;
}

export interface MatchScores {
  standings: Array<[id: string, points: number]>;
  stats: Array<[id: string, points: number, soaks: number, timesSoaked: number, targets: number]>;
  /** Ids of those who are out. */
  out: string[];
}

export interface ServerMessages {
  room: RoomInfo;
  match: MatchInfo;
  roster: RosterEntry[];
  snapshot: MatchSnapshot;
  /** After a match, for players with an account. */
  reward: Reward;
}

/** Reasons for closing a connection, next to those of Colyseus. */
export const CLOSE = { removed: 4400, misbehaved: 4401, timeUp: 4402, switchedOff: 4403, unchecked: 4404 };
