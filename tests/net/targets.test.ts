import { describe, expect, it } from 'vitest';
import { headingTo } from '../../src/bots/Bot';
import { DEFAULT_LOOK } from '../../src/characters/CharacterLook';
import { BALLOON_HUNT } from '../../src/game-modes/modes';
import { BACKYARD } from '../../src/maps/maps/backyard';
import { PLAYGROUND } from '../../src/maps/maps/playground';
import { ONLINE_MODES } from '../../src/net/protocol';
import type { GameWorld } from '../../src/game/GameWorld';
import { Loopback, type TestPlayer } from './loopback';

const inside = (link: Loopback): GameWorld => (link.server as unknown as { world: GameWorld }).world;
const places = (world: Pick<GameWorld, 'targets'> | TestPlayer['world']) =>
  world.targets.targets.map((target) => ({ ...target.position({ x: 0, y: 0, z: 0 }), isDown: target.isDown }));

/** Largest distance between where the server and a browser have a target. */
function largestGap(link: Loopback, { world }: TestPlayer): number {
  const seen = places(world);
  return Math.max(...places(inside(link)).map(({ x, y, z }, i) => Math.hypot(x - seen[i]!.x, y - seen[i]!.y, z - seen[i]!.z)));
}

describe('balloons and ducks in a match with others', () => {
  it('Practice stays a game for one person', () => {
    expect(ONLINE_MODES.map(({ id }) => id)).toContain('balloon-hunt');
    expect(ONLINE_MODES.map(({ id }) => id)).not.toContain('practice');
  });

  it.each([['without delay', 0, 0.2], ['with delay', 6, 0.6]])('are the same for everyone %s, also after joining late or coming back', async (_, delay, tolerance) => {
    const link = await Loopback.create(BACKYARD, BALLOON_HUNT, 2, { bots: true, delay, jitter: delay / 2, seconds: 300 });
    link.begin();
    const [a, b] = link.players as [TestPlayer, TestPlayer];
    let gap = 0;
    let same = 0;
    for (let i = 0; i < 90; i++) {
      link.run(1);
      gap = Math.max(gap, largestGap(link, a), largestGap(link, b));
      if (JSON.stringify(places(a.world).map(({ isDown }) => isDown)) === JSON.stringify(places(inside(link)).map(({ isDown }) => isDown))) same++;
    }
    expect(gap).toBeLessThan(tolerance);
    // Now and then something has just been hit.
    expect(same).toBeGreaterThan(67);
    expect(a.log.filter((name) => name === 'targetDown').length).toBeGreaterThan(3);

    link.server.add({ id: 'p3', name: 'Late', look: DEFAULT_LOOK, team: 'blue' });
    const late = await link.connect('p3', BACKYARD, BALLOON_HUNT);
    for (const { world } of [a, b]) world.setRoster(link.server.roster());
    expect(largestGap(link, late)).toBeLessThan(0.05);
    link.run(3);
    expect(largestGap(link, late)).toBeLessThan(tolerance);

    a.world.resume(structuredClone(link.server.info('p1')));
    link.run(1);
    expect(largestGap(link, a)).toBeLessThan(tolerance);
  });

  it('your own hits count, and only you are told about them', async () => {
    const link = await Loopback.create(PLAYGROUND, BALLOON_HUNT, 2, { delay: 3, seconds: 300 });
    link.begin();
    const [a, b] = link.players as [TestPlayer, TestPlayer];
    // The first player stands still and sprays at the nearest balloon or duck; the server puts them in front of the one in the sandbox.
    const { sim } = inside(link).humans[0]!;
    sim.controller.spawn({ position: [7.6, 0.15, 10.8], yaw: 0, team: 'blue' });
    link.run(0.5);
    const duck = a.world.targets.targets.findIndex(({ placement: { kind, position } }) => kind === 'duck' && position[0] === 10);
    const { position } = a.world.player.movement;
    a.world.player.camera.set(headingTo(position, a.world.targets.targets[duck]!.centre({ x: 0, y: 0, z: 0 })), -12);
    a.weapon = { trigger: true };
    link.run(2);
    a.weapon = {};
    link.run(0.5);
    expect(a.world.you.targets).toBe(1);
    expect(a.world.you.points).toBe(2);
    expect(a.log).toContain('splashed');
    expect(b.log).not.toContain('splashed');
    for (const { log } of [a, b]) expect(log.filter((name) => name === 'targetDown')).toHaveLength(1);
    expect(b.world.mode.standings()[0]).toMatchObject({ id: 'p1', points: 2 });
    expect(link.server.summary('p1')!.targets).toBe(1);
  });
});
