import { describe, expect, it } from 'vitest';
import { Competitor } from '../../src/game/Competitor';
import { HUNT_CONFIG } from '../../src/game-modes/BalloonHunt';
import { BALLOON_HUNT } from '../../src/game-modes/modes';
import { HuntedTarget } from '../../src/targets/HuntedTarget';
import { Target } from '../../src/targets/Target';
import { createGame } from '../helpers';
import { ALL_MAPS } from '../maps/allMaps';

const player = (id: string) => new Competitor(id, id, 'toyRed', id === 'you', id, null);

describe('Balloon Hunt', () => {
  const create = () => {
    const near = new Target({ kind: 'balloon', color: 'toyRed', position: [3, 2, 0] });
    const far = new Target({ kind: 'duck', color: 'toyRed', position: [30, 0, 0] });
    const hunted = [new HuntedTarget(near, [{ x: 0, y: 0, z: 0 }]), new HuntedTarget(far, [{ x: 26, y: 0, z: 0 }])];
    const [you, bot, other] = [player('you'), player('bot'), player('other')];
    const mode = BALLOON_HUNT.create(BALLOON_HUNT, {
      competitors: [you, bot, other],
      territory: null,
      items: null,
      ring: null,
      hunted,
      shotSpeed: () => 13,
      present: () => [],
      dropPlace: (place) => place,
      itemChanged: () => {},
      random: () => 0.5,
    });
    return { near, far, you, bot, other, mode };
  };
  const HERE = { x: 1, y: 0, z: 0 };
  const pop = (target: Target): void => target.takeHit({ by: 'x', power: 100 });

  it('gives points for targets, but not for soaking', () => {
    const { you, bot, mode } = create();
    mode.soaked(you, bot);
    expect(you.points).toBe(0);
    mode.targetDown(you, 2);
    expect(mode.standings()[0]).toMatchObject({ id: 'you', points: 2 });
  });

  it('sends bots to a place with a clear view, and lets them rest afterwards', () => {
    const { near, bot, mode } = create();
    expect(mode.botTask(bot, HERE)).toMatchObject({ goal: { x: 0 }, aimAt: { x: 3, y: 2 } });
    pop(near);
    expect(mode.botTask(bot, HERE)).toBeNull();
    mode.step(HUNT_CONFIG.rest * 2);
    expect(mode.botTask(bot, HERE)!.goal.x).toBe(26);
  });

  it('gives up after a while', () => {
    const { bot, mode } = create();
    mode.botTask(bot, HERE);
    mode.step(HUNT_CONFIG.patience + 1);
    expect(mode.botTask(bot, HERE)).toBeNull();
  });

  it('aims ahead of moving targets', () => {
    const target = new Target({ kind: 'balloon', color: 'toyRed', position: [0, 2, -5], motion: { offset: [4, 0, 0], period: 4 } });
    for (let i = 0; i < 60; i++) target.step(1 / 60);
    const { x } = target.position({ x: 0, y: 0, z: 0 });
    expect(new HuntedTarget(target, []).aimFrom({ x: 0, y: 0, z: 0 }, 13).x).toBeGreaterThan(x + 0.5);
  });
});

describe.each(ALL_MAPS)('hunting on $name', (map) => {
  it('bots find and hit balloons and ducks, but leave most of them to the player', async () => {
    const { world, run } = await createGame(map, BALLOON_HUNT, { matchSeconds: 300 });
    world.humans[0]!.wetness.isAway = true;
    run(180);
    const points = world.bots.bots.map(({ competitor }) => competitor.points);
    expect(points.every((one) => one > 0)).toBe(true);
    // A child gets one about every five seconds.
    for (const one of points) expect(one).toBeLessThan(40);
  });
});
