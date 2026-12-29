import { describe, expect, it } from 'vitest';
import { PRACTICE, SPLASH_BATTLE, TERRITORY_CONTROL } from '../../src/game-modes/modes';
import { MAPS } from '../../src/maps/maps';
import { PLAYGROUND } from '../../src/maps/maps/playground';
import {
  allowedWeapons, chosenWeapons, DEFAULT_WEAPON_RULES, presetOf, readPresets, readWeaponChoice, WEAPON_IDS, weaponsName, type WeaponRules,
} from '../../src/weapons/weaponRules';
import { createGame } from '../helpers';

const RULES: WeaponRules = {
  ownChoice: true,
  presets: [{ name: 'Water', weapons: ['water-gun', 'water-balloon'] }, { name: 'Sling', weapons: ['slingshot'] }],
};

describe('allowed weapons', () => {
  it('come from a preset or an own choice', () => {
    expect(chosenWeapons(RULES, 'Sling')).toEqual(['slingshot']);
    expect(chosenWeapons(RULES, ['bubble-gun', 'water-gun'])).toEqual(['water-gun', 'bubble-gun']);
    expect(weaponsName(RULES, ['bubble-gun', 'water-gun'])).toBe('2 weapons');
  });

  it('fall back to the first preset', () => {
    for (const choice of [null, 'Gone', []]) expect(presetOf(RULES, choice)!.name).toBe('Water');
    expect(presetOf({ ...RULES, ownChoice: false }, ['slingshot'])!.name).toBe('Water');
  });

  it('always include what the game needs', () => {
    expect(allowedWeapons(RULES, 'Sling', TERRITORY_CONTROL.startWeapon)).toEqual(['slingshot', 'paint-blaster']);
    expect(allowedWeapons(RULES, 'Sling', SPLASH_BATTLE.startWeapon)).toEqual(['slingshot']);
  });

  it('are checked', () => {
    expect(readPresets(DEFAULT_WEAPON_RULES.presets)).toEqual(DEFAULT_WEAPON_RULES.presets);
    expect(readPresets([{ name: ' A ', weapons: 'all' }])).toEqual([{ name: 'A', weapons: WEAPON_IDS }]);
    expect(readWeaponChoice(['slingshot', 'slingshot'])).toEqual({ choice: ['slingshot'] });
    for (const bad of [undefined, 3, [], ['cannon'], {}]) expect(readWeaponChoice(bad)).toBeNull();
  });
});

describe('weapons in a match', () => {
  it('begin with the favourite if it is allowed, and with the first one otherwise', async () => {
    const start = async (weapons: string[]) => (await createGame(PLAYGROUND, PRACTICE, { startWeapon: 'slingshot', weapons })).world.weapons.active.config.id;
    expect(await start(['bubble-gun', 'slingshot'])).toBe('slingshot');
    expect(await start(['bubble-gun', 'snowball-launcher'])).toBe('bubble-gun');
  });

  it('are skipped by the wheel and ignored by keys if they are not allowed', async () => {
    const { world, run } = await createGame(PLAYGROUND, PRACTICE, { bots: 0, weapons: ['water-balloon', 'bubble-gun', 'confetti-cannon'] });
    const turn = (weapon: object): number => {
      run(1 / 60, {}, weapon);
      return world.weapons.activeIndex;
    };
    expect([1, 1, 1, -1].map((cycle) => turn({ cycle }))).toEqual([4, 7, 1, 7]);
    expect([0, 3, 4].map((select) => turn({ select }))).toEqual([7, 7, 4]);
  });

  it('can be a single one', async () => {
    const { world, run } = await createGame(PLAYGROUND, PRACTICE, { bots: 0, weapons: ['slingshot'] });
    run(1 / 60, {}, { cycle: 1 });
    expect(world.weapons.active.config.id).toBe('slingshot');
  });
});

describe('any number of bots', () => {
  for (const { id, load } of MAPS) {
    it(`plays: ${id}`, async () => {
      const map = await load();
      for (const bots of [0, 7]) {
        const { world, run } = await createGame(map, SPLASH_BATTLE, { bots });
        expect(world.bots.bots).toHaveLength(bots);
        expect(new Set(world.competitors.map(({ id: one }) => one)).size).toBe(bots + 1);
        run(30);
        for (const { position } of world.bots.bots) expect(position.y).toBeGreaterThan(-2);
      }
    });
  }
});
