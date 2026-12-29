import { describe, expect, it } from 'vitest';
import { countBots } from '../../server/OnlineMatch';
import { DEFAULT_LOOK } from '../../src/characters/CharacterLook';
import { LAST_ONE_DRY } from '../../src/game-modes/modes';
import { PLAYGROUND } from '../../src/maps/maps/playground';
import { RING_CONFIG } from '../../src/ring/SafeRing';
import { Loopback, type TestPlayer } from './loopback';

const outsiders = ({ world }: TestPlayer): string[] =>
  [world.you, ...world.characters.map(({ competitor }) => competitor)].filter(({ isOut }) => isOut).map(({ id }) => id).sort();

describe('Last One Dry with others', () => {
  it('fills up to eight', () => {
    expect(countBots(LAST_ONE_DRY, [{ team: 'blue' }, { team: 'blue' }])).toBe(6);
  });

  it('shows everybody the same circle; whoever is out or late can walk, but not shoot or win', async () => {
    const link = await Loopback.create(PLAYGROUND, LAST_ONE_DRY, 3, { delay: 3, seconds: 600 });
    link.begin();
    const [a, b, c] = link.players as [TestPlayer, TestPlayer, TestPlayer];
    const { radius } = a.world.ring!;
    expect(radius).toBeGreaterThan(20);
    expect(b.world.ring).toEqual(a.world.ring);
    link.run(75);
    expect(a.world.ring!.radius).toBeLessThan(radius);

    // The connection of the first one is gone for too long.
    link.server.setConnected('p1', false);
    a.resting = true;
    link.run(RING_CONFIG.awaySeconds + 1);
    expect(b.log).toContain('soaked:p1');
    for (const player of link.players) expect(outsiders(player)).toEqual(['p1']);
    expect(b.world.match.phase).toBe('running');
    expect(b.world.characters.find(({ competitor }) => competitor.id === 'p1')!.isDown).toBe(true);

    // Back again, only to watch.
    link.server.setConnected('p1', true);
    a.world.resume(structuredClone(link.server.info('p1')));
    a.resting = false;
    link.run(0.5);
    const { ammo } = a.world.weapons.active;
    const start = { ...a.world.player.movement.position };
    a.world.corrections.largest = 0;
    a.log.length = 0;
    a.weapon = { trigger: true };
    a.move = { forward: 1 };
    link.run(1.5);
    a.weapon = {};
    a.move = {};
    link.run(0.5);
    const { x, z } = a.world.player.movement.position;
    expect(Math.hypot(x - start.x, z - start.z)).toBeGreaterThan(1);
    expect(a.world.weapons.active.ammo).toBe(ammo);
    expect(a.log).not.toContain('weaponFired');
    expect(a.world.corrections.largest).toBeLessThan(0.05);

    link.server.add({ id: 'p4', name: 'Late', look: DEFAULT_LOOK, team: 'blue' });
    const late = await link.connect('p4', PLAYGROUND, LAST_ONE_DRY);
    expect(late.world.you.isOut).toBe(true);
    for (const { world } of [a, b, c]) world.setRoster(link.server.roster());
    link.run(1);
    for (const player of link.players) expect(outsiders(player)).toEqual(['p1', 'p4']);

    link.server.remove('p3');
    link.run(0.5);
    expect(b.world.match.phase).toBe('over');
    expect(link.server.summary('p2')).toMatchObject({ won: true, finished: true });
    expect(link.server.summary('p1')).toMatchObject({ won: false });
  });
});
