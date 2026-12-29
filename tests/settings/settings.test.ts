import { describe, expect, it } from 'vitest';
import { BACKPACKS, COSTUMES, DEFAULT_LOOK, HATS, LOOK_COLORS, readLook } from '../../src/characters/CharacterLook';
import { QUALITY, QUALITY_LEVELS } from '../../src/settings/quality';
import { DEFAULT_SETTINGS, MOUSE_SPEED, readSettings } from '../../src/settings/Settings';

describe('settings', () => {
  it('uses defaults for missing or damaged data', () => {
    for (const text of [null, '', '{', 'null', '7', '[]', '{"quality":"ultra","mouseSpeed":"fast","look":3}']) {
      expect(readSettings(text)).toEqual(DEFAULT_SETTINGS);
    }
  });

  it('keeps valid values and limits numbers', () => {
    const saved = {
      ...DEFAULT_SETTINGS,
      muted: true,
      quality: 'low',
      style: 'toy',
      look: { costume: 'robot', color: 'pink', hat: 'crown', backpack: 'wings', extra: 'none' },
    };
    expect(readSettings(JSON.stringify(saved))).toEqual(saved);
    const wild = readSettings('{"effectsVolume":9,"ambienceVolume":-1,"mouseSpeed":99}');
    expect(wild).toMatchObject({ effectsVolume: 1, ambienceVolume: 0, mouseSpeed: MOUSE_SPEED.max });
  });

  it('keeps a known language only', () => {
    expect(readSettings('{"language":"es"}').language).toBe('es');
    for (const text of ['{"language":"xx"}', '{"language":3}', '{}']) expect(readSettings(text).language).toBeNull();
  });

  it('keeps chosen keys and buttons', () => {
    const text = '{"keys":{"jump":["KeyJ"]},"pad":{"jump":["Pad3"]},"padSpeed":99,"aimHelp":false}';
    expect(readSettings(text)).toEqual({
      ...DEFAULT_SETTINGS,
      keys: { ...DEFAULT_SETTINGS.keys, jump: ['KeyJ'] },
      pad: { ...DEFAULT_SETTINGS.pad, jump: ['Pad3'] },
      padSpeed: MOUSE_SPEED.max,
      aimHelp: false,
    });
  });

  it('shows what is left in weapons unless they were switched off', () => {
    expect(readSettings('{}').weaponLevels).toBe(true);
    expect(readSettings('{"weaponLevels":false}').weaponLevels).toBe(false);
    expect(readSettings('{"weaponLevels":"no"}').weaponLevels).toBe(true);
  });

  it('reads the options that make playing easier', () => {
    const chosen = {
      textSize: 'largest', calmMotion: false, longMessages: true, pressOnce: true, alwaysRun: true, pointerAimHelp: true, botLevel: 'expert',
    };
    expect(readSettings(JSON.stringify(chosen))).toEqual({ ...DEFAULT_SETTINGS, ...chosen });
    const damaged = '{"textSize":"huge","calmMotion":"yes","longMessages":1,"pressOnce":null,"alwaysRun":"x","pointerAimHelp":[],"botLevel":"angry"}';
    expect(readSettings(damaged)).toEqual(DEFAULT_SETTINGS);
    // The system decides until the player does.
    expect(DEFAULT_SETTINGS.calmMotion).toBeNull();
  });

  it('translates the moods that bots had before there were levels', () => {
    const level = (text: string) => readSettings(text).botLevel;
    expect(level('{"botMood":"peaceful"}')).toBe('peaceful');
    // What was normal then is easy now.
    expect(level('{"botMood":"normal"}')).toBe('easy');
    expect(level('{"botMood":"gentle"}')).toBe('easy');
    expect(level('{"botMood":"peaceful","botLevel":"hard"}')).toBe('hard');
    expect(readSettings('{"botMood":"peaceful"}')).not.toHaveProperty('botMood');
  });

  it('reads how matches are played', () => {
    for (const chosen of [{ botCount: 0 }, { botCount: 7, matchWeapons: 'Only water' }, { matchWeapons: ['slingshot'] }, { hitZones: true }]) {
      expect(readSettings(JSON.stringify(chosen))).toEqual({ ...DEFAULT_SETTINGS, ...chosen });
    }
    expect(readSettings('{"botCount":99}').botCount).toBe(7);
    expect(readSettings('{"botCount":"3","matchWeapons":["cannon"]}')).toEqual(DEFAULT_SETTINGS);
    expect(readSettings('{"matchWeapons":[]}')).toEqual(DEFAULT_SETTINGS);
  });

  it('remembers the map, the game and the length of a match', () => {
    const chosen = { mapId: 'backyard', modeId: 'golden-duck', matchMinutes: 10 };
    expect(readSettings(JSON.stringify(chosen))).toEqual({ ...DEFAULT_SETTINGS, ...chosen });
    expect(readSettings('{"mapId":7,"modeId":null,"matchMinutes":4}')).toEqual(DEFAULT_SETTINGS);
  });

  it('gets cheaper with lower quality', () => {
    const [low, medium, high] = QUALITY_LEVELS.map((level) => QUALITY[level]);
    expect(low!.pixelRatio).toBeLessThan(medium!.pixelRatio);
    expect(medium!.pixelRatio).toBeLessThan(high!.pixelRatio);
    expect(low!.shadowResolution).toBe(0);
  });
});

describe('character looks', () => {
  it('offers the planned themes and enough choices', () => {
    const names = COSTUMES.map(({ name }) => name);
    expect(names).toEqual(expect.arrayContaining(['Astronaut', 'Pirate', 'Dinosaur', 'Robot', 'Superhero', 'Explorer']));
    for (const options of [COSTUMES, LOOK_COLORS, HATS, BACKPACKS]) {
      expect(new Set(options.map(({ id }) => id)).size).toBe(options.length);
    }
  });

  it('replaces unknown parts one by one', () => {
    expect(readLook({ costume: 'cat', color: 'gold', hat: 'crown' })).toEqual({
      ...DEFAULT_LOOK,
      costume: 'cat',
      hat: 'crown',
    });
  });
});
