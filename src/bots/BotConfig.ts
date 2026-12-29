import type { MovementConfig } from '../player/PlayerMovement';
import type { CharacterLook } from '../characters/CharacterLook';
import type { WeaponConfig } from '../weapons/WeaponConfig';

export interface BotCharacter {
  name: string;
  look: CharacterLook;
}

export interface BotConfig {
  /** Used in this order; the length is the highest number of bots. */
  characters: readonly BotCharacter[];
  /** Wetness, in water gun hits, that tags a bot. */
  hitsNeeded: number;
  /** Seconds before a tagged bot comes back. */
  respawnDelay: number;

  radius: number;
  height: number;
  eyeHeight: number;
  movement: MovementConfig;
  /** Degrees per second. Slow enough to run around a bot. */
  turnSpeed: number;

  /** How far a bot notices the player, in metres. */
  sightRange: number;
  /** Seconds of visible warning before a bot sprays. */
  warningTime: number;
  /** Seconds of spraying. */
  burstTime: number;
  /** Seconds a bot leaves everyone alone after spraying the player. */
  restTime: number;
  /** The same after spraying another bot. Too short, and good bots only fight each other instead of fetching flags. */
  restTimeBots: number;
  /** Seconds after an attack on the player during which no bot starts another one. */
  groupRestTime: number;
  /** How many bots may go for the player at the same time. */
  maxAttackers: number;
  /**
   * For games in which being soaked is the end: seconds at the start without any attack, and
   * after a bot is soaked without attacks between bots. The limits above then also protect
   * bots from each other, and only one bot at a time goes for another. 0 for none of this.
   */
  truceTime: number;
  /** How far a bot aims ahead of someone who moves: 0 not at all, 1 exactly where they will be. */
  lead: number;
  /** Steps from side to side while spraying. */
  strafes: boolean;
  /** Seconds a bot goes after a player whom it has attacked. */
  pursueTime: number;
  /** Factors for all of their weapons. */
  weapon: { fireRate: number; speed: number; spread: number };
}

/** The easy bots, on which all others are based. Tuned to be gentle: a player who stands still in the open is soaked once or twice a minute. */
export const BOT_CONFIG: BotConfig = {
  characters: [
    { name: 'Bubbles', look: { costume: 'astronaut', color: 'toyBlue', hat: 'costume', backpack: 'costume', extra: 'none' } },
    { name: 'Puddle', look: { costume: 'dinosaur', color: 'toyGreen', hat: 'costume', backpack: 'costume', extra: 'none' } },
    { name: 'Splashy', look: { costume: 'pirate', color: 'toyOrange', hat: 'costume', backpack: 'costume', extra: 'none' } },
    { name: 'Drizzle', look: { costume: 'robot', color: 'toyPurple', hat: 'costume', backpack: 'costume', extra: 'none' } },
    { name: 'Squishy', look: { costume: 'cat', color: 'toyYellow', hat: 'costume', backpack: 'costume', extra: 'none' } },
    { name: 'Sprinkle', look: { costume: 'superhero', color: 'pink', hat: 'costume', backpack: 'costume', extra: 'none' } },
    { name: 'Ripple', look: { costume: 'explorer', color: 'white', hat: 'costume', backpack: 'costume', extra: 'none' } },
  ],
  hitsNeeded: 16,
  respawnDelay: 4,

  radius: 0.35,
  height: 1.4,
  eyeHeight: 1.05,
  movement: {
    walkSpeed: 2.6,
    runSpeed: 2.6,
    groundAcceleration: 15,
    airAcceleration: 5,
    gravity: 20,
    jumpHeight: 0.5,
    maxFallSpeed: 30,
    coyoteTime: 0,
    jumpBuffer: 0,
  },
  turnSpeed: 200,

  sightRange: 11,
  warningTime: 0.9,
  burstTime: 1.2,
  restTime: 5,
  restTimeBots: 1,
  groupRestTime: 3.5,
  maxAttackers: 1,
  truceTime: 0,
  lead: 0,
  strafes: false,
  pursueTime: 0,
  weapon: { fireRate: 1, speed: 1, spread: 1 },
};

export const MAX_BOTS = BOT_CONFIG.characters.length;

/** From the easiest to the hardest. */
export const BOT_LEVELS = ['peaceful', 'easy', 'normal', 'hard', 'expert'] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];

export const DEFAULT_BOT_LEVEL: BotLevel = 'easy';

const { movement } = BOT_CONFIG;

/** Harder bots are more skilful. They never get stronger drops or need more hits. */
export const BOT_CONFIGS: Readonly<Record<BotLevel, BotConfig>> = {
  /** They still splash each other, so a stray drop can hit the player. */
  peaceful: { ...BOT_CONFIG, maxAttackers: 0 },
  easy: BOT_CONFIG,
  normal: {
    ...BOT_CONFIG,
    movement: { ...movement, walkSpeed: 3.4, runSpeed: 3.4 },
    turnSpeed: 240,
    sightRange: 13,
    warningTime: 0.7,
    burstTime: 1.6,
    restTime: 3,
    restTimeBots: 2,
    groupRestTime: 2,
    maxAttackers: 2,
    lead: 0.3,
    weapon: { fireRate: 1.15, speed: 1.1, spread: 0.8 },
  },
  hard: {
    ...BOT_CONFIG,
    movement: { ...movement, walkSpeed: 4.6, runSpeed: 4.6, groundAcceleration: 30 },
    turnSpeed: 320,
    sightRange: 16,
    warningTime: 0.45,
    burstTime: 2.2,
    restTime: 1.5,
    restTimeBots: 3,
    groupRestTime: 0.7,
    maxAttackers: 3,
    lead: 0.8,
    strafes: true,
    pursueTime: 3,
    weapon: { fireRate: 1.5, speed: 1.4, spread: 0.5 },
  },
  expert: {
    ...BOT_CONFIG,
    movement: { ...movement, walkSpeed: 5.6, runSpeed: 5.6, groundAcceleration: 30 },
    turnSpeed: 420,
    sightRange: 19,
    warningTime: 0.3,
    burstTime: 2.8,
    restTime: 0.7,
    restTimeBots: 3,
    groupRestTime: 0,
    maxAttackers: 4,
    lead: 1,
    strafes: true,
    pursueTime: 6,
    weapon: { fireRate: 1.8, speed: 1.6, spread: 0.3 },
  },
};

/** For the menus. */
export const BOT_LEVEL_CHOICES: ReadonlyArray<{ id: BotLevel; name: string; description: string }> = [
  { id: 'peaceful', name: 'Peaceful', description: 'They never go for you.' },
  { id: 'easy', name: 'Easy', description: 'They splash you now and then. For children from 5 to 8.' },
  { id: 'normal', name: 'Normal', description: 'They are quicker, and two may go for you at once.' },
  { id: 'hard', name: 'Hard', description: 'They aim ahead, dodge and follow you. Tough for adults, too.' },
  { id: 'expert', name: 'Expert', description: 'Very fast and accurate, and they hardly ever rest. Good luck!' },
];

export function isBotLevel(value: unknown): value is BotLevel {
  return BOT_LEVELS.some((level) => level === value);
}

/** A weapon in the hands of these bots. Browsers know weapons by their id, so everything else stays. */
export function armBots(weapon: WeaponConfig, { weapon: { fireRate, speed, spread } }: BotConfig): WeaponConfig {
  return {
    ...weapon,
    fireRate: weapon.fireRate * fireRate,
    projectileSpeed: weapon.projectileSpeed * speed,
    spread: weapon.spread * spread,
  };
}
