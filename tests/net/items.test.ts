import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK } from '../../src/characters/CharacterLook';
import { CAPTURE_THE_FLAG, GOLDEN_DUCK } from '../../src/game-modes/modes';
import type { CarriedItems } from '../../src/items/CarriedItems';
import { headingTo } from '../../src/bots/Bot';
import { PLAYGROUND } from '../../src/maps/maps/playground';
import { Loopback, type TestPlayer } from './loopback';

/** Without the places of carried items, which are shown a little in the past. */
const known = ({ world }: TestPlayer): unknown =>
  (world.items as CarriedItems).save().map(([id, carrier, x, y, z, isHome]) => (carrier ? [id, carrier] : [id, x, y, z, isHome]));
const onServer = (link: Loopback): unknown =>
  link.server.info('p1').items.map(([id, carrier, x, y, z, isHome]) => (carrier ? [id, carrier] : [id, x, y, z, isHome]));

/** Lets a player walk to a place until something is true. */
function walk(link: Loopback, player: TestPlayer, to: { x: number; z: number }, until: () => boolean, run = true): void {
  for (let i = 0; i < 40 && !until(); i++) {
    link.run(0.25, () => {
      const { movement, camera } = player.world.player;
      camera.set(headingTo(movement.position, { ...to, y: 0 }), 0);
      const distance = Math.hypot(movement.position.x - to.x, movement.position.z - to.z);
      player.move = { forward: distance > 0.5 ? 1 : 0, run };
    });
  }
  player.move = {};
  expect(until()).toBe(true);
}

describe('items in a match with others', () => {
  it('are the same for everyone, also for those who join late or come back', async () => {
    const link = await Loopback.create(PLAYGROUND, CAPTURE_THE_FLAG, 2, { bots: true, delay: 3, seconds: 300 });
    link.begin();
    const [a, b] = link.players as [TestPlayer, TestPlayer];
    for (let i = 0; i < 22; i++) {
      link.run(5);
      // Evenly matched bots need about a minute for the first flag. The latest news needs a moment.
      const before = JSON.stringify(onServer(link));
      link.run(0.2);
      if (JSON.stringify(onServer(link)) !== before) continue;
      expect(known(a)).toEqual(onServer(link));
      expect(known(b)).toEqual(onServer(link));
    }
    expect(a.log.filter((name) => name === 'itemChanged').length).toBeGreaterThan(1);

    link.server.add({ id: 'p3', name: 'Late', look: DEFAULT_LOOK, team: 'blue' });
    const late = await link.connect('p3', PLAYGROUND, CAPTURE_THE_FLAG);
    expect(known(late)).toEqual(onServer(link));
    for (const { world } of [a, b]) world.setRoster(link.server.roster());

    a.world.resume(structuredClone(link.server.info('p1')));
    expect(known(a)).toEqual(onServer(link));
  });

  it('the holder gets points, walks as the server says, and loses the duck by leaving', async () => {
    const link = await Loopback.create(PLAYGROUND, GOLDEN_DUCK, 2, { delay: 6, seconds: 300 });
    link.begin();
    const [a, b] = link.players as [TestPlayer, TestPlayer];
    const [x, , z] = PLAYGROUND.duck;
    const holder = (player: TestPlayer) => player.world.items!.items[0]!.carrier;
    // Around the tower first, from wherever the match began.
    const { position } = a.world.player.movement;
    walk(link, a, { x: 14, z: Math.sign(position.z) * 13 }, () => Math.hypot(position.x - 14, Math.abs(position.z) - 13) < 1);
    walk(link, a, { x, z }, () => holder(a) === 'p1');
    // Everybody may notice the lost speed, but only as a small correction.
    expect(a.world.corrections.largest).toBeLessThan(1.2);
    a.world.corrections.largest = 0;
    a.move = { forward: 1, run: true };
    a.world.player.camera.set(180, 0);
    link.run(1);
    a.move = {};
    link.run(3);
    expect(a.world.corrections.largest).toBeLessThan(0.05);
    expect(holder(b)).toBe('p1');
    expect(a.world.you.points).toBeGreaterThan(2);
    const seen = b.world.items!.items[0]!.position;
    const real = a.world.player.movement.position;
    expect(Math.hypot(seen.x - real.x, seen.z - real.z)).toBeLessThan(0.1);

    link.server.setConnected('p1', false);
    link.run(1);
    expect(holder(b)).toBeNull();
    expect(b.log.filter((name) => name === 'itemChanged')).toHaveLength(2);
  });
});
