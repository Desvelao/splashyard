import type { Competitor, TeamId } from '../game/Competitor';
import type { CarriedItem, CarriedItems, ItemChange, ItemKind } from '../items/CarriedItems';
import type { Ring } from '../ring/SafeRing';
import type { ColorName } from '../style/VisualStyle';
import type { HuntedTarget } from '../targets/HuntedTarget';
import type { Territory } from '../territory/Territory';
import type { Vec3 } from '../utils/MathUtils';

/** One line of the scoreboard: a competitor or a team. */
export interface Standing {
  /** Of the competitor or the team. */
  id: string;
  name: string;
  color: ColorName;
  points: number;
  /** The player, or the player's team. */
  isYours: boolean;
}

/** What a bot should do when it is not busy with an opponent. */
export interface BotTask {
  /** Place to go to. */
  goal: Readonly<Vec3>;
  /** Spot to shoot at once there. Without it, being there is enough. */
  aimAt?: Vec3;
  /** The spot needs paint, not just a hit. */
  paints?: boolean;
  /** More important than going after a player. */
  urgent?: boolean;
}

/** Someone who is on the map right now. */
export interface Present {
  competitor: Competitor;
  /** Feet. */
  position: Readonly<Vec3>;
}

export interface GameModeContext {
  competitors: readonly Competitor[];
  territory: Territory | null;
  /** Flags or the golden duck. */
  items: CarriedItems | null;
  /** Where it does not rain. */
  ring: Ring | null;
  /** Balloons and ducks for bots to shoot at. */
  hunted: readonly HuntedTarget[];
  /** Of what a bot has in its hands, in m/s. */
  shotSpeed(bot: Competitor): number;
  /** Everybody who is on the map: neither soaked, nor away, nor gone. */
  present(): readonly Present[];
  /** The nearest place on the ground that everybody can reach. */
  dropPlace(position: Readonly<Vec3>): Readonly<Vec3>;
  /** Tells everybody what has happened. `by` is the id of a competitor. */
  itemChanged(change: ItemChange, item: CarriedItem, by: string | null): void;
  random: () => number;
}

/** Settings of a mode. The game reads these; it never asks which mode is running. */
export interface GameModeConfig {
  id: string;
  name: string;
  description: string;
  /** Shown when the match begins. Written for the Blue Team, on which a player alone always is. */
  goal: string;
  /** The same for the Orange Team, if the goal names a team or a colour. */
  orangeGoal?: string;
  teams: boolean;
  /** Without teams: true lets all bots play together against the player, false makes everyone play alone. */
  botsTogether: boolean;
  /** The player always begins at the first spawn point. */
  fixedStart: boolean;
  /** Balloons and ducks are placed on the map. */
  targets: boolean;
  /** Areas can be painted. */
  territory: boolean;
  /** What can be carried around. Null for nothing. */
  items: ItemKind | null;
  /** It rains outside a circle that gets smaller. */
  ring: boolean;
  /** Whoever is soaked, or comes late, only watches. Everybody starts far away from the others. */
  knockout: boolean;
  /** Can also be played with others. */
  online: boolean;
  bots: number;
  minutes: number;
  /** Seconds of countdown before a match. */
  introSeconds: number;
  /** Points for soaking an opponent. */
  pointsPerSoak: number;
  /** Label of the player's own points. */
  scoreLabel: string;
  /** Null uses the player's favourite. */
  startWeapon: string | null;
  create(config: GameModeConfig, context: GameModeContext): GameMode;
}

/** What to tell a player of this team. */
export function goalOf({ goal, orangeGoal }: GameModeConfig, team: TeamId | null): string {
  return (team === 'orange' && orangeGoal) || goal;
}

/**
 * The rules that decide who gets points and who wins. Modes know competitors and
 * territory only, not players, weapons or bots.
 */
export interface GameMode {
  readonly config: GameModeConfig;
  /** `by` is null if it was the rain. */
  soaked(by: Competitor | null, victim: Competitor): void;
  targetDown(by: Competitor, points: number): void;
  /** Paint landed. Returns true if the place can be claimed. */
  painted(by: Competitor, point: Vec3): boolean;
  step(dt: number): void;
  /** True if the match is over before the time is up. */
  isDecided(): boolean;
  /** Best first. Empty if nobody competes. */
  standings(): readonly Standing[];
  /** Null lets the bot wander. */
  botTask(bot: Competitor, position: Readonly<Vec3>): BotTask | null;
  reset(): void;
}
