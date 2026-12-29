import { isBotLevel, MAX_BOTS } from '../src/bots/BotConfig';
import { readLook } from '../src/characters/CharacterLook';
import { MAPS } from '../src/maps/maps';
import { isPlayerName, type PlayerName } from '../src/net/names';
import {
  KEYS,
  MAX_FRAMES_PER_PACKET,
  ONLINE,
  ONLINE_MODES,
  PROTOCOL_VERSION,
  type InputFrame,
  type InputPacket,
  type JoinOptions,
  type RoomConfig,
} from '../src/net/protocol';
import { readWeaponChoice } from '../src/weapons/weaponRules';
import type { CharacterLook } from '../src/characters/CharacterLook';

/**
 * Nothing from a browser is trusted. Every reader builds a new object from
 * checked values, or returns null.
 */

const ALL_KEYS = Object.values(KEYS).reduce((all, key) => all | key, 0);

type Unknown = Record<string, unknown>;

const isObject = (value: unknown): value is Unknown =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isWhole = (value: unknown, min: number, max: number): value is number =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

const isAngle = (value: unknown, limit: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit;

const copyName = (name: PlayerName): PlayerName => (typeof name === 'string' ? name : [name[0], name[1]]);

export function readJoin(value: unknown): JoinOptions | null {
  if (!isObject(value) || value.version !== PROTOCOL_VERSION || !isPlayerName(value.name)) return null;
  const { ticket } = value;
  if (ticket !== null && (typeof ticket !== 'string' || ticket.length > 100)) return null;
  return { version: PROTOCOL_VERSION, ticket, name: copyName(value.name), look: readLook(value.look) };
}

export function readProfile(value: unknown): { name: PlayerName; look: CharacterLook } | null {
  if (!isObject(value) || !isPlayerName(value.name)) return null;
  return { name: copyName(value.name), look: readLook(value.look) };
}

export function readConfig(value: unknown): RoomConfig | null {
  if (!isObject(value)) return null;
  const map = MAPS.find(({ id }) => id === value.map);
  const mode = ONLINE_MODES.find(({ id }) => id === value.mode);
  const minutes = ONLINE.minutes.find((option) => option === value.minutes);
  const { botCount, hitZones } = value;
  if (botCount !== null && !(Number.isInteger(botCount) && Number(botCount) >= 0 && Number(botCount) <= MAX_BOTS)) return null;
  const weapons = readWeaponChoice(value.weapons);
  if (!map || !mode || !minutes || !weapons || !isBotLevel(value.botLevel) || typeof hitZones !== 'boolean') return null;
  return { map: map.id, mode: mode.id, minutes, botCount: botCount as number | null, botLevel: value.botLevel, weapons: weapons.choice, hitZones };
}

function readFrame(value: unknown): InputFrame | null {
  if (!Array.isArray(value) || value.length !== 5) return null;
  const [keys, yaw, pitch, select, cycle] = value as unknown[];
  if (!isWhole(keys, 0, ALL_KEYS) || !isAngle(yaw, 360) || !isAngle(pitch, 90)) return null;
  if (!isWhole(select, -1, 9) || !isWhole(cycle, -1, 1)) return null;
  return [keys, yaw, pitch, select, cycle];
}

export function readPacket(value: unknown): InputPacket | null {
  if (!isObject(value) || !isWhole(value.first, 0, Number.MAX_SAFE_INTEGER)) return null;
  const { first, frames } = value;
  if (!Array.isArray(frames) || frames.length === 0 || frames.length > MAX_FRAMES_PER_PACKET) return null;
  const checked: InputFrame[] = [];
  for (const frame of frames) {
    const good = readFrame(frame);
    if (!good) return null;
    checked.push(good);
  }
  return { first, frames: checked };
}
