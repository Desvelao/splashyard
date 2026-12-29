import { describe, expect, it } from 'vitest';
import { Competitor, TEAMS } from '../../src/game/Competitor';
import { describeResults } from '../../src/game/results';
import { goalOf, type GameModeConfig } from '../../src/game-modes/GameMode';
import { CAPTURE_THE_FLAG, GAME_MODES, PRACTICE, SPLASH_BATTLE, TEAM_SPLASH, TERRITORY_CONTROL } from '../../src/game-modes/modes';
import { TERRITORY_CONFIG } from '../../src/game-modes/TerritoryControl';
import { BACKYARD } from '../../src/maps/maps/backyard';
import { PLAYGROUND } from '../../src/maps/maps/playground';
import { Territory } from '../../src/territory/Territory';
import { createGame } from '../helpers';
import { ALL_MAPS } from '../maps/allMaps';

const [blue, orange] = TEAMS;
const you = () => new Competitor('you', 'You', 'toyBlue', true, 'blue', blue);
const mate = () => new Competitor('mate', 'Mate', 'toyBlue', false, 'blue', blue);
const rival = () => new Competitor('rival', 'Rival', 'toyOrange', false, 'orange', orange);
/** Modes need no player, weapon, physics or map. */
const rules = (config: GameModeConfig, competitors: Competitor[], territory: Territory | null = null) =>
  config.create(config, {
    competitors,
    territory,
    items: null,
    ring: null,
    hunted: [],
    shotSpeed: () => 13,
    present: () => [],
    dropPlace: (position) => position,
    itemChanged: () => {},
    random: () => 0.5,
  });

describe('the goal that is shown', () => {
  it('names the own team and the other one', () => {
    expect(goalOf(TEAM_SPLASH, 'orange')).toBe('You are on the Orange Team. Soak the Blue Team!');
    expect(goalOf(TERRITORY_CONTROL, 'orange')).toContain('orange');
    expect(goalOf(CAPTURE_THE_FLAG, 'orange')).toContain('blue flag');
    expect(goalOf(TEAM_SPLASH, 'blue')).toBe(TEAM_SPLASH.goal);
    expect(goalOf(SPLASH_BATTLE, null)).toBe(SPLASH_BATTLE.goal);
    for (const mode of GAME_MODES.filter(({ teams }) => teams)) expect(mode.orangeGoal, mode.id).toBeDefined();
  });
});

describe('Splash Battle', () => {
  it('gives points for each soak, and ranks everyone', () => {
    const [a, b, c] = [you(), mate(), rival()];
    const mode = rules(SPLASH_BATTLE, [a, b, c]);
    mode.soaked(c, a);
    mode.soaked(c, b);
    mode.soaked(a, b);
    expect(mode.standings().map(({ name, points }) => [name, points])).toEqual([
      ['Rival', 2],
      ['You', 1],
      ['Mate', 0],
    ]);
  });
});

describe('Team Splash', () => {
  it('adds up the points of the team', () => {
    const [a, b, c] = [you(), mate(), rival()];
    const mode = rules(TEAM_SPLASH, [a, b, c]);
    mode.soaked(a, c);
    mode.soaked(b, c);
    mode.soaked(c, a);
    expect(mode.standings()).toMatchObject([
      { name: 'Blue Team', points: 2, isYours: true },
      { name: 'Orange Team', points: 1, isYours: false },
    ]);
  });
});

describe('Territory', () => {
  const zones = [
    { name: 'A', centre: [0, 0], size: [4, 4] },
    { name: 'B', centre: [20, 0], size: [4, 4] },
  ] as const;
  const create = () => new Territory(zones, (x) => (x > 21 ? null : 0));

  it('has tiles only where there is ground', () => {
    const { tiles } = create();
    expect(tiles.filter(({ zone }) => zone === 0)).toHaveLength(16);
    expect(tiles.filter(({ zone }) => zone === 1)).toHaveLength(12);
  });

  it('is claimed and taken back by paint nearby', () => {
    const territory = create();
    expect(territory.claim({ x: 0, y: 0, z: 0 }, 'blue', 1)).toBe(4);
    expect(territory.claim({ x: 0, y: 0, z: 0 }, 'blue', 1)).toBe(0);
    expect(territory.claim({ x: 0, y: 0, z: 0 }, 'orange', 1)).toBe(4);
    expect(territory.claim({ x: 10, y: 0, z: 0 }, 'blue', 1)).toBeNull();
    expect(territory.claim({ x: 0, y: 5, z: 0 }, 'blue', 1)).toBeNull();
    expect(territory.share(0, 'orange')).toBe(0.25);
  });

  it('is held with more than half of the tiles', () => {
    const territory = create();
    expect(territory.holder(0)).toBeNull();
    territory.claim({ x: 0, y: 0, z: 0 }, 'blue', 10);
    expect(territory.holder(0)).toBe('blue');
    for (const tile of territory.tiles.slice(0, 8)) tile.owner = 'orange';
    expect(territory.holder(0)).toBeNull();
  });
});

describe('Territory Control', () => {
  const zones = [{ name: 'A', centre: [0, 0], size: [4, 4] }] as const;

  it('gives the team points over time for held areas, and counts tiles for the painter', () => {
    const territory = new Territory(zones, () => 0);
    const [a, b] = [you(), rival()];
    const mode = rules(TERRITORY_CONTROL, [a, b], territory);
    mode.step(5);
    expect(mode.standings().every(({ points }) => points === 0)).toBe(true);
    for (const { position } of territory.tiles) expect(mode.painted(a, position)).toBe(true);
    expect(a.points).toBe(16);
    for (let i = 0; i < 10; i++) mode.step(TERRITORY_CONFIG.secondsPerPoint);
    expect(mode.standings()[0]).toMatchObject({ name: 'Blue Team', points: 10 });
    mode.reset();
    expect(territory.holder(0)).toBeNull();
    expect(mode.standings()[0]!.points).toBe(0);
  });

  it('sends bots to areas that their team does not have', () => {
    const territory = new Territory([...zones, { name: 'B', centre: [30, 0], size: [4, 4] }], () => 0);
    const bot = rival();
    const mode = rules(TERRITORY_CONTROL, [you(), bot], territory);
    expect(mode.botTask(bot, { x: 1, y: 0, z: 0 })!.goal.x).toBe(0);
    territory.claim({ x: 0, y: 0, z: 0 }, 'orange', 10);
    expect(mode.botTask(bot, { x: 1, y: 0, z: 0 })!.goal.x).toBe(30);
  });
});

describe('results', () => {
  const standing = (name: string, points: number, isYours = false) => ({ id: name, name, points, isYours, color: 'white' as const });
  const title = (standings: ReturnType<typeof standing>[], teams = false) =>
    describeResults(you(), standings, { teams, targets: false, scoreLabel: 'Score' }).title;

  it('names the winner, draws and places', () => {
    expect(title([standing('You', 30, true), standing('X', 10)])).toBe('You won!');
    expect(title([standing('X', 30), standing('You', 10, true)])).toBe('You came 2nd!');
    expect(title([standing('You', 10, true), standing('X', 10)])).toBe('Shared first place!');
    expect(title([standing('Orange Team', 5), standing('Blue Team', 2, true)], true)).toBe('Orange Team wins!');
    expect(title([standing('Blue Team', 2, true), standing('Orange Team', 2)], true)).toBe("It's a draw!");
    expect(title([])).toBe("Time's up!");
  });
});

describe.each(ALL_MAPS)('all modes on $name', (map) => {
  it.each(GAME_MODES)('$name: runs from start to end, and again', async (mode) => {
    // Flags need more time than anything else, and on a big map a whole match.
    const seconds = mode === CAPTURE_THE_FLAG ? (map.meetingPoints ? 300 : 240) : 90;
    const { world, run, count } = await createGame(map, mode, { matchSeconds: seconds, startWeapon: 'slingshot' });
    expect(world.weapons.active.config.id).toBe(mode.startWeapon ?? 'slingshot');
    expect(world.competitors).toHaveLength(mode.bots + 1);
    expect(world.targets.targets.length > 0).toBe(mode.targets);
    run(seconds + 1);
    expect(count('matchEnded')).toBe(1);
    // Bots take part: they soak each other or paint, except in practice.
    const total = world.mode.standings().reduce((sum, { points }) => sum + points, 0);
    if (mode !== PRACTICE) expect(total).toBeGreaterThan(0);

    world.reset();
    expect(world.match.isOver).toBe(false);
    expect(world.mode.standings().every(({ points }) => points === 0)).toBe(true);
    expect(world.competitors.every(({ points, soaks, timesSoaked }) => points + soaks + timesSoaked === 0)).toBe(true);
    run(seconds + 1);
    expect(count('matchEnded')).toBe(2);
  });
});

describe('teams in a match', () => {
  it('are even with the player, start in their own base, and do not splash each other', async () => {
    const { world, run } = await createGame(BACKYARD, TEAM_SPLASH, { matchSeconds: 60 });
    const members = (id: string) => world.competitors.filter(({ team }) => team?.id === id);
    expect(members('blue')).toHaveLength(3);
    expect(members('orange')).toHaveLength(3);
    for (const bot of world.bots.bots) {
      const south = bot.movement.position.z > 0;
      expect(south).toBe(bot.competitor.team === blue);
    }
    run(60, {}, {}, () => {
      for (const bot of world.bots.bots) expect(bot.target?.side).not.toBe(bot.side);
    });
  });

  it('let the player claim an area with team-coloured paint', async () => {
    const { world, run } = await createGame(PLAYGROUND, TERRITORY_CONTROL, { bots: 0 });
    world.player.teleport({ x: 10, y: 0.15, z: 8 });
    for (let i = 0; i < 12; i++) {
      world.player.camera.set(i * 30, i % 2 === 0 ? -55 : -30);
      run(0.4, {}, { trigger: true });
      expect(world.projectiles.active.every(({ color }) => color === 'toyBlue')).toBe(true);
    }
    expect(world.territory!.holder(0)).toBe('blue');
    expect(world.you.points).toBeGreaterThan(12);
    run(5);
    expect(world.mode.standings()[0]!.points).toBeGreaterThan(3);
  });
});
