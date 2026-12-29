import { isLanguage, type Language } from '../i18n/language';
import { DEFAULT_LOOK, readLook, type CharacterLook } from '../characters/CharacterLook';
import { DEFAULT_BOT_LEVEL, isBotLevel, MAX_BOTS, type BotLevel } from '../bots/BotConfig';
import { DEFAULT_KEYS, DEFAULT_PAD, isKeyCode, isPadCode, readBindings, type Bindings, type KeyAction, type PadAction } from '../input/bindings';
import { isPlayerName, type PlayerName } from '../net/names';
import { ONLINE } from '../net/protocol';
import { isStyleId, type StyleId } from '../style/VisualStyle';
import { clamp } from '../utils/MathUtils';
import { QUALITY_LEVELS, type QualityLevel } from './quality';
import { parseSettings, SETTINGS_KEY, storedSettings } from './storage';
import { readWeaponChoice, type WeaponChoice } from '../weapons/weaponRules';

/** The player's choices. Stored in this browser. With an account, the look and the name are also kept there. */
export interface SettingsData {
  /** Null follows the browser. Used when the page is loaded. */
  language: Language | null;
  muted: boolean;
  /** Volumes from 0 to 1. */
  effectsVolume: number;
  ambienceVolume: number;
  /** Multiplies the normal mouse speed. */
  mouseSpeed: number;
  /** Multiplies how fast dragging a finger turns the view. */
  touchSpeed: number;
  /** Multiplies how fast the stick of a controller turns the view. */
  padSpeed: number;
  /** The stick turns the view more slowly near something to splash. */
  aimHelp: boolean;
  keys: Bindings<KeyAction>;
  pad: Bindings<PadAction>;
  /** 'auto' follows what was used last. A controller always works. */
  controls: Controls;
  quality: QualityLevel;
  /** Null uses the game's default look. */
  style: StyleId | null;
  /** Camera and weapon sway while moving. */
  viewMotion: boolean;
  /** The weapon in hand shows how much is left, with clear tanks or spare balls. */
  weaponLevels: boolean;
  textSize: TextSize;
  /** Fewer things move on the screen. Null follows the setting of the system. */
  calmMotion: boolean | null;
  longMessages: boolean;
  /** A press starts spraying and the next one stops, instead of holding. */
  pressOnce: boolean;
  alwaysRun: boolean;
  /** Like `aimHelp`, for mouse, keys and touch. */
  pointerAimHelp: boolean;
  /** Only for matches on this computer. In a room, the host chooses. */
  botLevel: BotLevel;
  /** Null for the usual number of the game. Like the weapons, only for matches on this computer. */
  botCount: number | null;
  /** What everybody may use. */
  matchWeapons: WeaponChoice;
  /** Hits depend on where they land. Also only for matches on this computer. */
  hitZones: boolean;
  /** Null for the usual length of the game. */
  matchMinutes: number | null;
  /** The map and the game chosen last. Null until the first choice. */
  mapId: string | null;
  modeId: string | null;
  startWeapon: string;
  look: CharacterLook;
  /** Chosen from ready-made words; null until the first time. */
  onlineName: PlayerName | null;
}

export const CONTROLS = ['auto', 'mouse', 'touch'] as const;
export type Controls = (typeof CONTROLS)[number];

export const TEXT_SIZES = ['normal', 'large', 'largest'] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

export const MOUSE_SPEED = { min: 0.25, max: 2.5 };

export const DEFAULT_SETTINGS: SettingsData = {
  language: null,
  muted: false,
  effectsVolume: 0.8,
  ambienceVolume: 0.6,
  mouseSpeed: 1,
  touchSpeed: 1,
  padSpeed: 1,
  aimHelp: true,
  keys: DEFAULT_KEYS,
  pad: DEFAULT_PAD,
  controls: 'auto',
  quality: 'high',
  style: null,
  viewMotion: true,
  weaponLevels: true,
  textSize: 'normal',
  calmMotion: null,
  longMessages: false,
  pressOnce: false,
  alwaysRun: false,
  pointerAimHelp: false,
  botLevel: DEFAULT_BOT_LEVEL,
  botCount: null,
  matchWeapons: null,
  hitZones: false,
  matchMinutes: null,
  mapId: null,
  modeId: null,
  startWeapon: 'water-gun',
  look: DEFAULT_LOOK,
  onlineName: null,
};

/** Reads stored settings. Missing or damaged values become the default. */
export function readSettings(text: string | null, defaults = DEFAULT_SETTINGS): SettingsData {
  const data = parseSettings(text);
  const flag = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback);
  const number = (value: unknown, fallback: number, min: number, max: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? clamp(value, min, max) : fallback;
  return {
    language: isLanguage(data.language) ? data.language : defaults.language,
    muted: flag(data.muted, defaults.muted),
    effectsVolume: number(data.effectsVolume, defaults.effectsVolume, 0, 1),
    ambienceVolume: number(data.ambienceVolume, defaults.ambienceVolume, 0, 1),
    mouseSpeed: number(data.mouseSpeed, defaults.mouseSpeed, MOUSE_SPEED.min, MOUSE_SPEED.max),
    touchSpeed: number(data.touchSpeed, defaults.touchSpeed, MOUSE_SPEED.min, MOUSE_SPEED.max),
    padSpeed: number(data.padSpeed, defaults.padSpeed, MOUSE_SPEED.min, MOUSE_SPEED.max),
    aimHelp: flag(data.aimHelp, defaults.aimHelp),
    keys: readBindings(data.keys, DEFAULT_KEYS, isKeyCode),
    pad: readBindings(data.pad, DEFAULT_PAD, isPadCode),
    controls: CONTROLS.find((one) => one === data.controls) ?? defaults.controls,
    quality: QUALITY_LEVELS.find((level) => level === data.quality) ?? defaults.quality,
    style: isStyleId(data.style) ? data.style : defaults.style,
    viewMotion: flag(data.viewMotion, defaults.viewMotion),
    weaponLevels: flag(data.weaponLevels, defaults.weaponLevels),
    textSize: TEXT_SIZES.find((size) => size === data.textSize) ?? defaults.textSize,
    calmMotion: typeof data.calmMotion === 'boolean' ? data.calmMotion : defaults.calmMotion,
    longMessages: flag(data.longMessages, defaults.longMessages),
    pressOnce: flag(data.pressOnce, defaults.pressOnce),
    alwaysRun: flag(data.alwaysRun, defaults.alwaysRun),
    pointerAimHelp: flag(data.pointerAimHelp, defaults.pointerAimHelp),
    botLevel: readBotLevel(data, defaults.botLevel),
    botCount: typeof data.botCount === 'number' ? Math.round(number(data.botCount, 0, 0, MAX_BOTS)) : defaults.botCount,
    matchWeapons: readWeaponChoice(data.matchWeapons)?.choice ?? defaults.matchWeapons,
    hitZones: flag(data.hitZones, defaults.hitZones),
    matchMinutes: ONLINE.minutes.find((minutes) => minutes === data.matchMinutes) ?? defaults.matchMinutes,
    mapId: typeof data.mapId === 'string' ? data.mapId : defaults.mapId,
    modeId: typeof data.modeId === 'string' ? data.modeId : defaults.modeId,
    startWeapon: typeof data.startWeapon === 'string' ? data.startWeapon : defaults.startWeapon,
    look: readLook(data.look),
    onlineName: isPlayerName(data.onlineName) ? data.onlineName : defaults.onlineName,
  };
}

/** Before there were levels, bots had a mood: normal, which is easy now, gentle or peaceful. */
function readBotLevel({ botLevel, botMood }: Record<string, unknown>, fallback: BotLevel): BotLevel {
  if (isBotLevel(botLevel)) return botLevel;
  return botMood === 'peaceful' ? 'peaceful' : fallback;
}

/** Keeps the settings, saves them, and tells others about changes. */
export class Settings {
  private current: SettingsData;
  private readonly listeners: Array<(data: Readonly<SettingsData>) => void> = [];

  constructor(defaults = DEFAULT_SETTINGS) {
    this.current = readSettings(storedSettings(), defaults);
  }

  get data(): Readonly<SettingsData> {
    return this.current;
  }

  change(changes: Partial<SettingsData>): void {
    this.current = { ...this.current, ...changes };
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.current));
    } catch {
      // The choice then lasts until the page is closed.
    }
    for (const listener of this.listeners) listener(this.current);
  }

  /** Calls the listener now and after every change. */
  follow(listener: (data: Readonly<SettingsData>) => void): void {
    this.listeners.push(listener);
    listener(this.current);
  }
}
