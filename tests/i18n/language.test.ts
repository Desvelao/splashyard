import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BOT_CONFIG, BOT_LEVEL_CHOICES } from '../../src/bots/BotConfig';
import { BACKPACKS, COSTUMES, EXTRAS, HATS, LOOK_COLORS } from '../../src/characters/CharacterLook';
import { Competitor, TEAMS } from '../../src/game/Competitor';
import { GAME_MODES } from '../../src/game-modes/modes';
import { ES } from '../../src/i18n/es';
import { pickLanguage, t, tText, translated, useLanguage } from '../../src/i18n/language';
import { shownName, shownPlayer } from '../../src/i18n/names';
import { KEY_ACTIONS, PAD_ACTIONS } from '../../src/input/bindings';
import type { CarriedItem } from '../../src/items/CarriedItems';
import { itemMessage } from '../../src/items/itemMessage';
import { MAPS } from '../../src/maps/maps';
import { ADJECTIVES, ANIMALS } from '../../src/net/names';
import { ACHIEVEMENTS } from '../../src/progress/achievements';
import { STYLE_NAMES } from '../../src/style/VisualStyle';
import { DEFAULT_WEAPON_RULES, presetName } from '../../src/weapons/weaponRules';
import { PLAYER_WEAPONS } from '../../src/weapons/weapons';

const messages: Readonly<Record<string, string>> = ES.messages;

afterEach(() => useLanguage('en'));

describe('choosing the language', () => {
  it('prefers the choice of the player, then the browser, then English', () => {
    expect(pickLanguage('en', ['es-ES'])).toBe('en');
    expect(pickLanguage(null, ['es-MX', 'en'])).toBe('es');
    expect(pickLanguage(undefined, ['fr-FR', 'ES', 'en'])).toBe('es');
    expect(pickLanguage('xx', ['fr', 'de'])).toBe('en');
    expect(pickLanguage(null, [])).toBe('en');
  });
});

describe('English', () => {
  it('shows the texts of the code without remarks', () => {
    expect(t('Back|worn')).toBe('Back');
    expect(tText('Back|move')).toBe('Back');
    expect(t('You soaked {name}!', { name: 'Puddle' })).toBe('You soaked Puddle!');
    expect(shownName('Happy Otter')).toBe('Happy Otter');
  });
});

describe('Spanish', () => {
  beforeEach(() => useLanguage('es'));

  it('has every value of the English text', () => {
    const values = (text: string): string[] => (text.match(/\{\w+\}/g) ?? []).sort();
    for (const [key, message] of Object.entries(messages)) {
      expect(message.trim(), key).not.toBe('');
      expect(values(message), key).toEqual(values(key));
    }
  });

  it('has all texts that come from data', async () => {
    const maps = await Promise.all(MAPS.map((map) => map.load()));
    const texts = [
      ...[...GAME_MODES, ...MAPS, ...PLAYER_WEAPONS, ...BOT_LEVEL_CHOICES, ...ACHIEVEMENTS].flatMap(({ name, description }) => [name, description]),
      ...GAME_MODES.flatMap(({ goal, orangeGoal = goal, scoreLabel }) => [goal, orangeGoal, scoreLabel]),
      ...maps.flatMap(({ zones }) => zones.map(({ name }) => name)),
      ...[...COSTUMES, ...LOOK_COLORS, ...HATS, ...BACKPACKS, ...EXTRAS, ...TEAMS, ...DEFAULT_WEAPON_RULES.presets, ...BOT_CONFIG.characters].map(({ name }) => name),
      ...Object.values(STYLE_NAMES),
      ...[...Object.values(KEY_ACTIONS), ...Object.values(PAD_ACTIONS)].map((text) => text.replace(/^Weapon \d$/, 'Weapon {number}')),
      'You', 'Low', 'Medium', 'High',
    ];
    expect(texts.filter((text) => !Object.hasOwn(messages, text))).toEqual([]);
  });

  it('has all messages of the server for players', () => {
    const files = readdirSync('server/accounts').map((name) => join('server/accounts', name));
    const found = [...files, 'server/ArenaRoom.ts', 'server/createServer.ts'].flatMap((path) =>
      [...readFileSync(path, 'utf8').matchAll(/(?:(?:AccountError|ServerError)\((?:\d+|REFUSED), |nonsense\((?:message = )?|OUT_OF_DATE = |send\(503, \{ error: )(['`])(.*?)\1/g)].map((match) => match[2]!),
    );
    expect(found.length).toBeGreaterThan(30);
    const samples = found.flatMap((text) =>
      text.includes('${time}') ? ['5 minutes', '40 seconds'].map((time) => text.replace('${time}', time)) : [text.replace(/\$\{\w+\}/, '8')],
    );
    expect(samples.filter((text) => tText(text) === text)).toEqual([]);
    expect(tText('Too many wrong tries. Please wait 5 minutes.')).toBe('Demasiados intentos fallidos. Espera 5 minutos.');
  });

  it('leaves unknown texts alone', () => {
    expect(tText('Something new')).toBe('Something new');
    expect(tText('constructor')).toBe('constructor');
    expect(presetName('Only water')).toBe('Solo agua');
    // Written by an administrator.
    expect(presetName('Jump')).toBe('Jump');
  });

  it('translates names, with the right ending', () => {
    expect(shownName('Golden Otter')).toBe('Nutria Dorada');
    expect(shownName('Golden Fox')).toBe('Zorro Dorado');
    expect(shownName('Puddle')).toBe('Charquito');
    expect(shownName('You')).toBe('Tú');
    expect(shownName('Player 3')).toBe('Jugador 3');
    const all = ADJECTIVES.flatMap((_, adjective) => ANIMALS.map((_, animal) => shownPlayer([adjective, animal])));
    expect(new Set(all).size).toBe(ADJECTIVES.length * ANIMALS.length);
    expect(all.join()).not.toContain('undefined');
  });

  it('keeps everything else of the things to choose from', () => {
    expect(translated([{ id: 'cat', name: 'Cat' }])).toEqual([{ id: 'cat', name: 'Gato' }]);
  });

  it('makes sentences about flags', () => {
    const [blue, orange] = TEAMS;
    const you = new Competitor('you', 'You', 'toyRed', true, 'player', blue);
    const bot = new Competitor('bot', 'Puddle', 'toyGreen', false, 'bots', orange);
    const flag = (team: 'blue' | 'orange') => ({ kind: 'flag', team }) as CarriedItem;
    expect(itemMessage('taken', flag('orange'), you, you)).toBe('¡Tienes la bandera naranja! ¡Llévala a tu base!');
    expect(itemMessage('taken', flag('blue'), bot, you)).toBe('¡Charquito se ha llevado tu bandera!');
    expect(itemMessage('returned', flag('orange'), null, you)).toBe('La bandera naranja ha vuelto.');
  });
});
