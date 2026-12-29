import { describe, expect, it } from 'vitest';
import { chooseWeapon, type Situation } from '../../src/bots/chooseWeapon';
import type { Bot } from '../../src/bots/Bot';
import { SPLASH_BATTLE, TERRITORY_CONTROL } from '../../src/game-modes/modes';
import { PLAYGROUND } from '../../src/maps/maps/playground';
import { WEAPON_IDS } from '../../src/weapons/weaponRules';
import { PLAYER_WEAPONS } from '../../src/weapons/weapons';
import { BOT_WEAPONS } from '../../src/weapons/weapons/botWeapons';
import { createGame, seeded } from '../helpers';

const near: Situation = { type: 'opponent', distance: 3, crowd: false, careful: false, slowDown: false };
const middle: Situation = { ...near, distance: 6 };
const far: Situation = { ...near, distance: 10 };

/** Ids of everything that is chosen now and then. */
function choices(situation: Situation, ids = WEAPON_IDS, busy: readonly string[] = []): Set<string> {
  const random = seeded(1);
  const options = ids.map((id) => ({ config: BOT_WEAPONS[WEAPON_IDS.indexOf(id)]!, ready: !busy.includes(id) }));
  return new Set(Array.from({ length: 300 }, () => ids[chooseWeapon(options, situation, random)]!));
}

describe('the weapon that a bot chooses', () => {
  it('fits the situation', () => {
    const sorted = (situation: Situation): string[] => [...choices(situation)].sort();
    expect(sorted({ type: 'paint' })).toEqual(['paint-blaster']);
    expect(sorted({ type: 'target' })).toEqual(['foam-dart-blaster', 'slingshot', 'snowball-launcher']);
    expect(sorted(near)).toEqual(['bubble-gun', 'confetti-cannon', 'water-gun']);
    expect(sorted(far)).toEqual(['foam-dart-blaster', 'slingshot', 'snowball-launcher']);
    expect(sorted({ ...middle, crowd: true })).toEqual(['confetti-cannon', 'water-balloon']);
    expect(sorted({ ...middle, slowDown: true })).toEqual(['bubble-gun', 'snowball-launcher']);
    expect(sorted(middle)).toEqual([...WEAPON_IDS].sort());
  });

  it('does not splash somebody who should be left alone', () => {
    const chosen = choices({ ...middle, careful: true });
    expect(chosen.has('water-balloon') || chosen.has('confetti-cannon')).toBe(false);
  });

  it('is ready and reaches the opponent, if there is one like that', () => {
    expect(choices(near, ['water-gun', 'slingshot'], ['water-gun'])).toEqual(new Set(['slingshot']));
    expect(choices(near, ['water-gun'], ['water-gun'])).toEqual(new Set(['water-gun']));
    expect(choices({ ...near, distance: 14 }, ['confetti-cannon', 'water-gun'])).toEqual(new Set(['water-gun']));
  });
});

describe('weapons of bots', () => {
  it('have the same slots and models as those of players', () => {
    expect(BOT_WEAPONS.map(({ model }) => model)).toEqual(PLAYER_WEAPONS.map(({ model }) => model));
  });

  it('are always allowed ones, and change only between attacks', async () => {
    const weapons = ['water-balloon', 'slingshot', 'snowball-launcher', 'foam-dart-blaster'];
    const { world, run } = await createGame(PLAYGROUND, SPLASH_BATTLE, { bots: 7, weapons });
    const used = new Set<string>();
    const swaps = new Map<Bot, Set<number>>();
    const during = new Map<Bot, number>();
    run(90, {}, {}, () => {
      for (const { shooter, weapon } of world.projectiles.active) {
        if (shooter.id !== 'you') used.add(weapon.id);
      }
      for (const bot of world.bots.bots) {
        expect(weapons).toContain(WEAPON_IDS[bot.weaponIndex]);
        swaps.set(bot, (swaps.get(bot) ?? new Set()).add(bot.weaponIndex));
        if (bot.phase === 'warn') during.set(bot, bot.weaponIndex);
        if (bot.phase === 'spray') expect(bot.weaponIndex).toBe(during.get(bot));
      }
    });
    expect([...used].every((id) => weapons.includes(id.replace('bot-', '')))).toBe(true);
    expect(used.size).toBeGreaterThan(2);
    expect([...swaps.values()].some((slots) => slots.size > 1)).toBe(true);
  });

  it('are the paint blaster for painting, and others for opponents', async () => {
    const { world, run } = await createGame(PLAYGROUND, TERRITORY_CONTROL, { weapons: ['water-gun', 'paint-blaster'] });
    let painted = 0;
    let splashed = 0;
    run(120, {}, {}, () => {
      for (const { phase, weaponIndex } of world.bots.bots) {
        if (phase === 'paint') expect(WEAPON_IDS[weaponIndex]).toBe('paint-blaster');
        if (phase === 'paint') painted++;
        if (phase === 'spray' && WEAPON_IDS[weaponIndex] === 'water-gun') splashed++;
      }
    });
    expect(painted).toBeGreaterThan(0);
    expect(splashed).toBeGreaterThan(0);
  });
});
