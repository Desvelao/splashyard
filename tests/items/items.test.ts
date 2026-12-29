import { beforeEach, describe, expect, it } from 'vitest';
import { Competitor, TEAMS } from '../../src/game/Competitor';
import { FLAG_RETURN_TIME } from '../../src/game-modes/CaptureTheFlag';
import type { GameMode, GameModeConfig, Present } from '../../src/game-modes/GameMode';
import { CAPTURE_THE_FLAG, GOLDEN_DUCK } from '../../src/game-modes/modes';
import { CarriedItems } from '../../src/items/CarriedItems';
import { itemMessage } from '../../src/items/itemMessage';
import { PLAYGROUND } from '../../src/maps/maps/playground';
import { createGame } from '../helpers';
import { ALL_MAPS } from '../maps/allMaps';

const [blue, orange] = TEAMS;
const PLACES = { flags: { blue: [0, 0, 20], orange: [0, 0, -20] }, duck: [0, 0, 0] } as const;

/** The rules alone, with everybody where the test wants them. */
class Rules {
  readonly a = this.join('a', blue);
  readonly b = this.join('b', orange);
  readonly mate = this.join('mate', blue);
  present: Present[] = [this.a, this.b, this.mate];
  readonly items: CarriedItems;
  readonly mode: GameMode;
  readonly log: string[] = [];

  constructor(config: GameModeConfig) {
    this.items = new CarriedItems(config.items!, PLACES);
    this.mode = config.create(config, {
      competitors: this.present.map(({ competitor }) => competitor),
      territory: null,
      items: this.items,
      ring: null,
      hunted: [],
      shotSpeed: () => 13,
      present: () => this.present,
      // Whole numbers, to see that it is asked.
      dropPlace: ({ x, z }) => ({ x: Math.round(x), y: 0, z: Math.round(z) }),
      itemChanged: (change, item, by) => void this.log.push(`${change} ${item.id} ${by}`),
      random: () => 0.5,
    });
  }

  private join(id: string, team: (typeof TEAMS)[number]): Present & { position: { x: number; y: number; z: number } } {
    return { competitor: new Competitor(id, id, team.color, id === 'a', team.id, team), position: { x: 9, y: 0, z: 9 } };
  }

  go(who: Present, x: number, z: number, y = 0): void {
    Object.assign(who.position, { x, y, z });
    this.mode.step(0.1);
  }
}

describe('Golden Duck', () => {
  let rules: Rules;
  const duck = () => rules.items.items[0]!;
  beforeEach(() => void (rules = new Rules(GOLDEN_DUCK)));

  it('gives a point for every second with the duck, but none for soaking', () => {
    rules.go(rules.a, 0, 0.5);
    expect(duck().carrier).toBe('a');
    for (let i = 0; i < 50; i++) rules.mode.step(0.1);
    expect(rules.a.competitor.points).toBe(5);
    rules.mode.soaked(rules.a.competitor, rules.mate.competitor);
    expect(rules.a.competitor.points).toBe(5);
    expect(rules.mode.standings()[0]).toMatchObject({ id: 'a', points: 5 });
  });

  it('is dropped on a reachable place when its holder is soaked, and can be taken by others', () => {
    rules.go(rules.a, 0, 0.5);
    rules.go(rules.a, 5.3, 4.4);
    rules.mode.soaked(rules.b.competitor, rules.a.competitor);
    expect(duck()).toMatchObject({ carrier: null, position: { x: 5, y: 0, z: 4 }, isHome: false });
    rules.go(rules.a, 15, 15);
    rules.go(rules.b, 5, 4);
    expect(duck().carrier).toBe('b');
    expect(rules.log).toEqual(['taken duck a', 'dropped duck a', 'taken duck b']);
  });

  it('is dropped by someone who leaves or goes away', () => {
    rules.go(rules.a, 0, 0.5);
    rules.go(rules.a, 3, 0);
    rules.present = [rules.b, rules.mate];
    rules.mode.step(0.1);
    expect(duck()).toMatchObject({ carrier: null, position: { x: 3, z: 0 } });
  });

  it('cannot be touched from a tower', () => {
    rules.go(rules.a, 0, 0, 2.4);
    expect(duck().carrier).toBeNull();
  });

  it('attracts everybody except its holder, and starts over', () => {
    expect(rules.mode.botTask(rules.b.competitor, rules.b.position)!.goal).toMatchObject({ x: 0, z: 0 });
    rules.go(rules.a, 0, 0.5);
    rules.go(rules.a, 3, 1);
    expect(rules.mode.botTask(rules.a.competitor, rules.a.position)).toBeNull();
    expect(rules.mode.botTask(rules.b.competitor, rules.b.position)!.goal).toMatchObject({ x: 3, z: 1 });
    rules.mode.reset();
    expect(duck()).toMatchObject({ carrier: null, isHome: true, position: { x: 0, z: 0 } });
  });
});

describe('Capture the Flag', () => {
  let rules: Rules;
  const flag = (id: string) => rules.items.items.find((item) => item.id === id)!;
  const points = (id: string) => rules.mode.standings().find((standing) => standing.id === id)!.points;
  const goal = (who: Present) => rules.mode.botTask(who.competitor, who.position)!.goal;
  beforeEach(() => void (rules = new Rules(CAPTURE_THE_FLAG)));

  it('scores when the other flag comes to the own base', () => {
    rules.go(rules.a, 0, 20);
    expect(flag('blue').carrier).toBeNull();
    rules.go(rules.a, 0, -20);
    expect(flag('orange').carrier).toBe('a');
    expect(goal(rules.a)).toMatchObject({ z: 20 });
    rules.go(rules.a, 0, 19.5);
    expect(flag('orange')).toMatchObject({ carrier: null, isHome: true });
    expect([points('blue'), points('orange'), rules.a.competitor.points]).toEqual([1, 0, 1]);
    rules.mode.reset();
    expect(points('blue')).toBe(0);
  });

  it('also scores while the own flag is gone', () => {
    rules.go(rules.b, 0, 20);
    rules.go(rules.b, 9, 0);
    rules.go(rules.a, 0, -20);
    rules.go(rules.a, 0, 20);
    expect(points('blue')).toBe(1);
    expect(flag('blue').carrier).toBe('b');
  });

  it('a dropped flag is saved by its own team, or taken on by the other', () => {
    const lose = (): void => {
      rules.go(rules.a, 0, -20);
      rules.go(rules.a, 4, -10);
      rules.mode.soaked(rules.b.competitor, rules.a.competitor);
      rules.go(rules.a, 9, 9);
    };
    lose();
    expect(goal(rules.b)).toMatchObject({ x: 4, z: -10 });
    rules.go(rules.b, 4, -10);
    expect(flag('orange').isHome).toBe(true);
    rules.go(rules.b, 9, 9);
    lose();
    rules.go(rules.mate, 4, -10);
    expect(flag('orange').carrier).toBe('mate');
    expect(rules.log).toEqual([
      'taken orange a', 'dropped orange a', 'returned orange b', 'taken orange a', 'dropped orange a', 'taken orange mate',
    ]);
  });

  it('goes home by itself after a while', () => {
    rules.go(rules.a, 0, -20);
    rules.go(rules.a, 4, -10);
    rules.present = [rules.b];
    rules.mode.step(0.1);
    rules.mode.step(FLAG_RETURN_TIME - 1);
    expect(flag('orange').isHome).toBe(false);
    rules.mode.step(1);
    expect(flag('orange')).toMatchObject({ isHome: true, position: { z: -20 } });
    expect(rules.log.at(-1)).toBe('returned orange null');
  });
});

it('messages say whose flag it is', () => {
  const rules = new Rules(CAPTURE_THE_FLAG);
  const [own, other] = rules.items.items as [CarriedItems['items'][number], CarriedItems['items'][number]];
  const [a, b] = [rules.a.competitor, rules.b.competitor];
  expect(itemMessage('taken', other, a, a)).toBe('You have the orange flag! Bring it to your base!');
  expect(itemMessage('taken', own, b, a)).toBe('b took your flag!');
  expect(itemMessage('returned', own, null, a)).toBe('Your flag is back!');
});

describe.each(ALL_MAPS)('carrying on $name', (map) => {
  it.each([GOLDEN_DUCK, CAPTURE_THE_FLAG])('$name: bots alone score', async (mode) => {
    const { world, run } = await createGame(map, mode, { matchSeconds: 300 });
    // Out of the way of the bots, and never in reach of anything.
    world.humans[0]!.wetness.isAway = true;
    // Flags have a longer way on a big map.
    run(mode === CAPTURE_THE_FLAG && map.meetingPoints ? 300 : 180);
    const total = world.mode.standings().reduce((sum, { points }) => sum + points, 0);
    expect(total).toBeGreaterThan(mode === GOLDEN_DUCK ? 40 : 0);
    expect(world.you.points).toBe(0);
  });
});

it('whoever carries something can walk and shoot, but not run', async () => {
  const { world, run } = await createGame(PLAYGROUND, GOLDEN_DUCK, { bots: 0 });
  const [x, , z] = PLAYGROUND.duck;
  const speed = (): number => {
    run(0.6, { forward: 1, run: true });
    const { velocity } = world.player.movement;
    return Math.hypot(velocity.x, velocity.z);
  };
  world.player.teleport({ x: 0, y: 0.05, z: 14 });
  world.player.camera.set(-90, 0);
  expect(speed()).toBeGreaterThan(7);
  world.player.teleport({ x, y: 0.05, z });
  world.player.camera.set(180, 0);
  run(0.1);
  expect(world.items!.carriedBy(world.you.id)).toBeDefined();
  expect(speed()).toBeCloseTo(5, 0);
  const { ammo } = world.weapons.active;
  run(0.5, {}, { trigger: true });
  expect(world.weapons.active.ammo).toBeLessThan(ammo);
  world.reset();
  expect(world.items!.carriedBy(world.you.id)).toBeUndefined();
});
