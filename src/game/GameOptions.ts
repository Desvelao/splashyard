import { isBotLevel, MAX_BOTS, type BotLevel } from '../bots/BotConfig';
import { clamp } from '../utils/MathUtils';

export interface GameOptions {
  mapId: string | null;
  modeId: string | null;
  /** Number of bots, until another one is chosen. */
  bots: number | null;
  /** Used instead of the level in the settings, until another one is chosen. */
  botLevel: BotLevel | null;
  /** Name of a preset of weapons. */
  weapons: string | null;
  /** Used instead of the setting, until another choice is made. */
  hitZones: boolean | null;
  /** Overrides the length of a match. */
  matchSeconds: number | null;
  /** Pretended delay of the connection in milliseconds each way. Only during development. */
  lag: number;
}

/** Reads `?map=backyard&mode=team-splash&bots=2&level=hard&minutes=3`. Missing or unusable values become null. */
export function resolveGameOptions(search: string): GameOptions {
  const params = new URLSearchParams(search);
  const number = (name: string, min: number, max: number): number | null => {
    const text = params.get(name)?.trim();
    const value = Number(text);
    return !text || Number.isNaN(value) ? null : clamp(value, min, max);
  };
  const bots = number('bots', 0, MAX_BOTS);
  const level = params.get('level');
  const zones = params.get('zones');
  const minutes = number('minutes', 0.1, 60);
  return {
    mapId: params.get('map'),
    modeId: params.get('mode'),
    bots: bots === null ? null : Math.round(bots),
    botLevel: isBotLevel(level) ? level : null,
    weapons: params.get('weapons') || null,
    hitZones: zones === '1' ? true : zones === '0' ? false : null,
    matchSeconds: minutes === null ? null : minutes * 60,
    lag: import.meta.env.DEV ? (number('lag', 0, 1000) ?? 0) : 0,
  };
}
