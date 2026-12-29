import { WEAPON_IDS } from '../../src/weapons/weaponRules';
import { describe, expect, it } from 'vitest';
import { hasWon } from '../../src/game/results';
import { SPLASH_BATTLE, TEAM_SPLASH, TERRITORY_CONTROL } from '../../src/game-modes/modes';
import { BACKYARD } from '../../src/maps/maps/backyard';
import { PLAYGROUND } from '../../src/maps/maps/playground';
import { KEYS, ONLINE, type InputFrame } from '../../src/net/protocol';
import { DEFAULT_LOOK } from '../../src/characters/CharacterLook';
import { countBots, OnlineMatch } from '../../server/OnlineMatch';
import { headingTo } from '../../src/bots/Bot';
import { roundColor } from '../../src/weapons/balloonMotion';
import { PLAYER_WEAPONS } from '../../src/weapons/weapons';
import { CONFETTI_CANNON } from '../../src/weapons/weapons/ConfettiCannon';
import { PAINT_BLASTER } from '../../src/weapons/weapons/PaintBlaster';
import { WATER_BALLOON } from '../../src/weapons/weapons/WaterBalloon';
import { seeded } from '../helpers';
import { Loopback, type TestPlayer } from './loopback';
import { ALL_MAPS } from '../maps/allMaps';

const at = ({ world }: TestPlayer) => world.player.movement.position;
const seenBy = (viewer: TestPlayer, other: TestPlayer) =>
  viewer.world.characters.find(({ competitor }) => competitor.id === other.id)!;
const apart = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** The same in every run. Scraping along an edge can very rarely differ by a few centimetres, which the game corrects. */
const random = seeded(5);

/** Wild movement with turns, jumps and running. */
function wander(player: TestPlayer, time: number): void {
  const { camera } = player.world.player;
  camera.set(camera.yaw + Math.sin(time * 1.3) * 3, 0);
  player.move = { forward: 1, right: Math.sin(time) > 0.5 ? 1 : 0, run: Math.sin(time * 0.7) > 0, jump: random() < 0.02 };
}

describe('two players in one match', () => {
  it.each([
    ['without delay', 0, 0],
    ['with 100 ms delay each way', 6, 0],
    ['with an uneven connection', 4, 6],
  ])('movement is predicted exactly %s', async (_name, delay, jitter) => {
    for (const map of ALL_MAPS) {
      const link = await Loopback.create(map, SPLASH_BATTLE, 2, { delay, jitter });
      link.begin();
      let time = 0;
      link.run(15, () => {
        time += 1 / 60;
        for (const player of link.players) wander(player, time);
      });
      const [a, b] = link.players as [TestPlayer, TestPlayer];
      // Every step was the same on both sides, including ramps, trampolines and water.
      expect(a.world.corrections.largest, map.name).toBeLessThan(0.05);
      expect(apart(at(a), at(b))).toBeGreaterThan(1);
      // Once both stand still, everybody sees the same.
      for (const player of link.players) player.move = {};
      link.run(1.5);
      expect(apart(at(a), seenBy(b, a).position)).toBeLessThan(0.05);
      expect(apart(at(b), seenBy(a, b).position)).toBeLessThan(0.05);
    }
  });

  it('a player who is put somewhere else keeps walking without a correction', async () => {
    const link = await Loopback.create(PLAYGROUND, SPLASH_BATTLE, 2, { delay: 6 });
    link.begin();
    const [a] = link.players as [TestPlayer, TestPlayer];
    a.move = { forward: 1 };
    link.run(1);
    a.world.corrections.largest = 0;
    // As after being soaked. Only the server can do that.
    const { world } = link.server as unknown as { world: { humans: Array<{ sim: { controller: { spawn(to: unknown): void } } }> } };
    world.humans[0]!.sim.controller.spawn(PLAYGROUND.spawns[1]!);
    link.run(1);
    expect(a.world.corrections.largest).toBeLessThan(0.05);
  });

  it('others move smoothly in spite of an uneven connection', async () => {
    const link = await Loopback.create(PLAYGROUND, SPLASH_BATTLE, 2, { delay: 3, jitter: 3 });
    link.begin();
    const [a, b] = link.players as [TestPlayer, TestPlayer];
    a.move = { forward: 1 };
    link.run(0.6);
    let last = { ...seenBy(b, a).position };
    let largest = 0;
    link.run(1, () => {
      const { position } = seenBy(b, a);
      largest = Math.max(largest, apart(position, last));
      last = { ...position };
    });
    // Walking is 0.083 metres per step.
    expect(largest).toBeLessThan(0.25);
  });

  it('shots, hits and points reach everyone', async () => {
    const link = await Loopback.create(PLAYGROUND, SPLASH_BATTLE, 2, { delay: 3 });
    link.begin();
    const [a, b] = link.players as [TestPlayer, TestPlayer];
    // Walks up to the other player and sprays.
    link.run(25, () => {
      const target = seenBy(a, b).position;
      const { player, you } = a.world;
      if (you.points > 0) {
        a.weapon = {};
        a.move = {};
        return;
      }
      const distance = apart(at(a), target);
      player.camera.set(headingTo(at(a), target), -4);
      a.move = { forward: distance > 5 ? 1 : 0, right: Math.sin(Date.now() / 900) > 0 && distance > 8 ? 1 : 0, run: true };
      a.weapon = { trigger: distance < 9 };
    });
    expect(a.world.you.points).toBe(SPLASH_BATTLE.pointsPerSoak);
    expect(b.world.you.timesSoaked).toBe(1);
    for (const player of link.players) {
      expect(player.log).toContain('soaked:p2');
      expect(player.world.mode.standings()[0]).toMatchObject({ id: 'p1', points: 1, isYours: player === a });
    }
    expect(a.log).toContain('splashed');
    expect(b.log).toContain('playerHit');
    expect(b.log).toContain('botFired');
    // Back at a spawn point, on both sides.
    expect(PLAYGROUND.spawns.some(({ position: [x, , z] }) => Math.hypot(at(b).x - x, at(b).z - z) < 1)).toBe(true);
  });

  it('confetti bursts beside somebody it passes, on both sides', async () => {
    const link = await Loopback.create(PLAYGROUND, SPLASH_BATTLE, 2, { delay: 3 });
    link.begin();
    const [a, b] = link.players as [TestPlayer, TestPlayer];
    a.weapon = { select: PLAYER_WEAPONS.indexOf(CONFETTI_CANNON) };
    link.run(1 / 60);
    let fired = false;
    let wettest = 0;
    /** How close the shot was to the other player when it was last seen, in each browser. */
    const last = new Map<TestPlayer, number>();
    link.run(15, () => {
      const target = seenBy(a, b).position;
      const distance = Math.hypot(at(a).x - target.x, at(a).z - target.z);
      // Aims more than a metre beside the other player.
      const beside = (Math.atan2(1.1, distance) * 180) / Math.PI;
      a.world.player.camera.set(headingTo(at(a), target) + (distance < 6 ? beside : 0), 0);
      a.move = { forward: distance > 5 ? 1 : 0, run: true };
      a.weapon = { trigger: distance <= 5 && !fired };
      if (distance <= 5) fired = true;
      wettest = Math.max(wettest, b.world.wetness.level);
      for (const player of link.players) {
        const shot = player.world.projectiles.active[0];
        if (shot) last.set(player, Math.hypot(shot.position.x - at(b).x, shot.position.z - at(b).z));
      }
    });
    expect(fired).toBe(true);
    expect(wettest).toBeGreaterThan(0);
    for (const player of link.players) {
      expect(player.log).toContain('projectileExpired');
      expect(last.get(player)).toBeLessThan(1.6);
    }
  });

  it('ammunition stays the same on both sides', async () => {
    const link = await Loopback.create(PLAYGROUND, SPLASH_BATTLE, 1, { delay: 5, jitter: 3 });
    link.begin();
    const [a] = link.players as [TestPlayer];
    for (const select of [3, 1, 4, 0, 2]) {
      a.weapon = { select };
      link.run(1 / 60);
      for (let i = 0; i < 4; i++) {
        a.weapon = { trigger: true };
        link.run(0.4);
        a.weapon = {};
        link.run(0.1);
      }
      link.run(0.5);
      const own = link.server.takeSnapshots().get('p1')!.own!;
      expect(own.weapon.slice(0, 2)).toEqual([a.world.weapons.activeIndex, a.world.weapons.active.ammo]);
      expect(a.world.weapons.activeIndex).toBe(select);
    }
  });

  it('balloons have the same colours for everyone', async () => {
    const link = await Loopback.create(PLAYGROUND, SPLASH_BATTLE, 2, { delay: 3 });
    link.begin();
    const [a, b] = link.players as [TestPlayer, TestPlayer];
    a.weapon = { select: 1 };
    link.run(1 / 60);
    a.weapon = {};
    link.run(0.5);
    a.world.player.camera.set(a.world.player.camera.yaw, 40);
    for (const round of [4, 3, 2]) {
      const seen = [new Set<string>(), new Set<string>()];
      const look = (): void =>
        [a, b].forEach(({ world }, i) => {
          for (const { color, weapon } of world.projectiles.active) if (weapon === WATER_BALLOON) seen[i]!.add(color);
        });
      a.weapon = { trigger: true };
      link.run(0.1, look);
      a.weapon = {};
      link.run(4.5, look);
      expect(seen.map((colors) => [...colors])).toEqual([[roundColor(WATER_BALLOON, round)], [roundColor(WATER_BALLOON, round)]]);
    }
  });

  it.each([[true], [false]])('paint has the same colours for everyone, also if it follows the pots: %s', async (showsTanks) => {
    const link = await Loopback.create(PLAYGROUND, SPLASH_BATTLE, 2, { delay: 3 });
    link.begin();
    const [a, b] = link.players as [TestPlayer, TestPlayer];
    a.weapon = { select: 3 };
    link.run(1 / 60);
    a.weapon = {};
    link.run(0.5);
    a.world.player.camera.set(a.world.player.camera.yaw, 40);
    // In the order in which they appear.
    const seen: Array<{ ages: Map<object, number>; colors: string[] }> = [a, b].map(() => ({ ages: new Map(), colors: [] }));
    a.weapon = { trigger: true, showsTanks };
    link.run(5.9, () =>
      [a, b].forEach(({ world }, i) => {
        const { ages, colors } = seen[i]!;
        for (const shot of world.projectiles.active) {
          if (shot.weapon !== PAINT_BLASTER) continue;
          // Projectiles are used again for later shots.
          if (shot.age < (ages.get(shot) ?? Infinity)) colors.push(shot.color);
          ages.set(shot, shot.age);
        }
      }),
    );
    const [own, others] = seen.map(({ colors }) => colors) as [string[], string[]];
    expect(own.length).toBeGreaterThan(25);
    expect(others.length).toBeGreaterThan(20);
    expect(others).toEqual(own.slice(0, others.length));
    const pots = own.map((_, i) => ['toyBlue', 'toyYellow', 'toyRed'][Math.floor(i / 10)]);
    if (showsTanks) expect(own).toEqual(pots);
    else expect(own).not.toEqual(pots);
  });

  it('painted areas are the same for everyone', async () => {
    const link = await Loopback.create(BACKYARD, TERRITORY_CONTROL, 2, { bots: true, delay: 3 });
    link.begin();
    link.run(20);
    const owners = link.players.map(({ world }) => world.territory!.tiles.map(({ owner }) => owner));
    expect(owners[0]!.filter(Boolean).length).toBeGreaterThan(5);
    link.run(0.5);
    const after = link.players.map(({ world }) => JSON.stringify(world.territory!.tiles.map(({ owner }) => owner)));
    expect(after[0]).toBe(after[1]);
    expect(link.server.info('p1').tiles).toHaveLength(owners[0]!.length);
  });

  it('ends for everyone at the same time', async () => {
    const link = await Loopback.create(PLAYGROUND, TEAM_SPLASH, 2, { bots: true, seconds: 12, delay: 2 });
    link.begin();
    link.run(13);
    expect(link.server.isOver).toBe(true);
    for (const { world, log } of link.players) {
      expect(world.match.phase).toBe('over');
      expect(log.filter((name) => name === 'matchEnded')).toHaveLength(1);
      expect(log.filter((name) => name === 'matchStarted')).toHaveLength(1);
      expect(log.filter((name) => name === 'countdown').length).toBeGreaterThan(7);
    }
  });
});

describe('cheating', () => {
  const alone = async () => {
    const match = await OnlineMatch.create({
      number: 1,
      map: PLAYGROUND,
      mode: SPLASH_BATTLE,
      seconds: 60,
      botCount: 0,
      weapons: WEAPON_IDS,
      botLevel: 'easy',
      people: [{ id: 'p1', name: 'A', look: DEFAULT_LOOK, team: 'blue' }],
      random: () => 0,
    });
    for (let i = 0; i < ONLINE.introSeconds * 60 + 2; i++) match.step();
    const place = () => match.takeSnapshots().get('p1')!.own!.movement.position;
    return { match, place };
  };
  const RUN: InputFrame = [KEYS.forward | KEYS.run, 0, 0, -1, 0];

  /** Runs for two seconds, sending `factor` times as much input as allowed. */
  const distance = async (factor: number): Promise<number> => {
    const { match, place } = await alone();
    let last = place();
    let walked = 0;
    let first = 0;
    for (let i = 0; i < 120; i++) {
      // Turns all the time, so that nothing is in the way.
      const frames = Array.from({ length: factor }, (_, j): InputFrame => [RUN[0], ((first + j) * 4) % 360, 0, -1, 0]);
      match.receive('p1', { first, frames });
      first += factor;
      match.step();
      const now = place();
      walked += apart(now, last);
      last = now;
    }
    return walked;
  };

  it('sending more input does not make anybody faster', async () => {
    const honest = await distance(1);
    expect(honest).toBeGreaterThan(10);
    // At most the half second that everybody may catch up after a hiccup.
    expect(await distance(20)).toBeLessThan(honest + 4.5);
  });

  it('old and repeated input is ignored', async () => {
    const { match, place } = await alone();
    const start = place();
    for (let i = 0; i < 60; i++) {
      match.receive('p1', { first: 0, frames: [RUN, RUN] });
      match.step();
    }
    expect(apart(start, place())).toBeLessThan(0.5);
  });

  it('saved-up input cannot be used all at once', async () => {
    const { match, place } = await alone();
    const start = place();
    for (let i = 0; i < 300; i++) match.step();
    match.receive('p1', { first: 0, frames: Array.from({ length: 30 }, () => RUN) });
    match.step();
    expect(apart(start, place())).toBeLessThan(0.5);
  });
});

describe('coming and going', () => {
  it('fills up with bots, evenly', () => {
    const people = (...teams: Array<'blue' | 'orange'>) => teams.map((team) => ({ team }));
    expect(countBots(SPLASH_BATTLE, people('blue'))).toBe(3);
    expect(countBots(SPLASH_BATTLE, people('blue', 'blue', 'blue', 'blue', 'blue'))).toBe(0);
    expect(countBots(TEAM_SPLASH, people('blue', 'orange'))).toBe(4);
    expect(countBots(TEAM_SPLASH, people('blue', 'blue', 'blue', 'blue'))).toBe(4);
  });

  it('has as many bots as chosen, but at most eight with the people', () => {
    const people = (count: number) => Array.from({ length: count }, () => ({ team: 'blue' as const }));
    expect(countBots(SPLASH_BATTLE, people(2), 0)).toBe(0);
    expect(countBots(SPLASH_BATTLE, people(1), 7)).toBe(7);
    expect(countBots(TEAM_SPLASH, people(3), 7)).toBe(5);
    expect(countBots(TEAM_SPLASH, people(8), 7)).toBe(0);
  });

  it('spreads any number of bots evenly', async () => {
    const link = await Loopback.create(PLAYGROUND, TEAM_SPLASH, 2, { bots: 6, teams: ['blue', 'blue'] });
    expect(link.server.roster().filter(({ team }) => team === 'blue')).toHaveLength(4);
    expect(link.server.roster()).toHaveLength(8);
  });

  it('refuses weapons that are not allowed, also from tampered browsers', async () => {
    const link = await Loopback.create(PLAYGROUND, SPLASH_BATTLE, 1, { weapons: ['slingshot', 'bubble-gun'], delay: 2 });
    link.begin();
    const [a] = link.players as [TestPlayer];
    expect(a.world.weapons.active.config.id).toBe('slingshot');
    const slot = () => link.server.takeSnapshots().get('p1')!.own!.weapon[0];
    a.weapon = { select: 4 };
    link.run(0.5);
    expect([slot(), a.world.weapons.activeIndex]).toEqual([4, 4]);
    // The browser believes that everything is allowed.
    Object.assign(a.world.weapons, { allowed: WEAPON_IDS.map(() => true) });
    a.weapon = { select: 0 };
    link.run(0.5);
    expect(slot()).toBe(4);
  });

  it('shows bots with the allowed weapon that they have on the server', async () => {
    const weapons = ['slingshot', 'bubble-gun', 'snowball-launcher'];
    const link = await Loopback.create(PLAYGROUND, SPLASH_BATTLE, 1, { bots: 7, weapons, seconds: 60 });
    link.begin();
    const [a] = link.players as [TestPlayer];
    const shown = new Map<string, Set<string>>();
    link.run(40, () => {
      for (const { competitor, weaponIndex, weaponModels } of a.world.characters) {
        expect(weapons).toContain(weaponModels[weaponIndex]);
        shown.set(competitor.id, (shown.get(competitor.id) ?? new Set()).add(weaponModels[weaponIndex]!));
      }
      for (const { weapon } of a.world.projectiles.active) expect(weapons).toContain(weapon.id.replace('bot-', ''));
    });
    expect(shown.size).toBe(7);
    expect([...shown.values()].some((models) => models.size > 1)).toBe(true);
  });

  it('gives both teams the same size, whoever chose which', async () => {
    const link = await Loopback.create(PLAYGROUND, TEAM_SPLASH, 3, { bots: true, teams: ['orange', 'orange', 'blue'] });
    const roster = link.server.roster();
    expect(roster.filter(({ team }) => team === 'blue')).toHaveLength(3);
    expect(roster.filter(({ team }) => team === 'orange')).toHaveLength(3);
    expect(link.players[0]!.world.you.team!.id).toBe('orange');
  });

  it('players without input are taken off the map, and come back', async () => {
    const link = await Loopback.create(PLAYGROUND, SPLASH_BATTLE, 2);
    link.begin();
    const [a, b] = link.players as [TestPlayer, TestPlayer];
    expect(seenBy(b, a).isAway).toBe(false);
    a.resting = true;
    link.run(5);
    expect(seenBy(b, a).isAway).toBe(true);
    a.resting = false;
    link.run(0.5);
    expect(seenBy(b, a).isAway).toBe(false);
  });

  it('someone can join late, and someone can leave', async () => {
    const link = await Loopback.create(PLAYGROUND, TEAM_SPLASH, 2, { bots: true });
    link.begin();
    link.server.add({ id: 'p3', name: 'Late', look: DEFAULT_LOOK, team: 'blue' });
    const late = await link.connect('p3', PLAYGROUND, TEAM_SPLASH);
    for (const { world } of link.players) world.setRoster(link.server.roster());
    late.move = { forward: 1 };
    link.run(1);
    late.move = {};
    link.run(1);
    const [a] = link.players as [TestPlayer];
    expect(apart(at(late), seenBy(a, late).position)).toBeLessThan(0.05);

    link.server.remove('p2');
    a.world.setRoster(link.server.roster());
    link.run(1);
    expect(a.world.characters.some(({ competitor }) => competitor.id === 'p2')).toBe(false);
    expect(link.server.roster().some(({ id }) => id === 'p2')).toBe(false);
  });

  it('a player who lost the connection goes on where they were', async () => {
    const link = await Loopback.create(PLAYGROUND, SPLASH_BATTLE, 2);
    link.begin();
    const [a] = link.players as [TestPlayer];
    a.move = { forward: 1 };
    link.run(1);
    const before = { ...at(a) };
    link.server.setConnected('p1', false);
    a.resting = true;
    link.run(3);
    link.server.setConnected('p1', true);
    a.world.resume(structuredClone(link.server.info('p1')));
    a.resting = false;
    a.move = {};
    link.run(1);
    expect(apart(before, at(a))).toBeLessThan(1);
    a.move = { forward: -1 };
    link.run(1);
    expect(apart(before, at(a))).toBeGreaterThan(2);
  });
});

describe('what a match was worth', () => {
  it('counts the time on the map, soaks, tiles and the end', async () => {
    const link = await Loopback.create(PLAYGROUND, TERRITORY_CONTROL, 2, { seconds: 10 });
    link.begin();
    const [a, b] = link.players as [TestPlayer, TestPlayer];
    b.resting = true;
    link.run(4);
    expect(link.server.summary(a.id)).toMatchObject({ finished: false, together: true, won: false, tiles: 0 });
    link.run(8);
    const [first, second] = [link.server.summary(a.id)!, link.server.summary(b.id)!];
    expect(first.finished).toBe(true);
    expect(first.seconds).toBeGreaterThan(9);
    expect(first.seconds).toBeLessThanOrEqual(10.1);
    // Someone who only watched the menu has not played.
    expect(second.seconds).toBeLessThan(5);
    expect(link.server.summary('p9')).toBeNull();
  });

  it('needs more points than everybody else for a win', () => {
    const line = (id: string, points: number) => ({ id, name: id, color: 'toyRed' as const, points, isYours: false });
    expect(hasWon([line('a', 20), line('b', 10)], 'a')).toBe(true);
    expect(hasWon([line('a', 20), line('b', 10)], 'b')).toBe(false);
    expect(hasWon([line('a', 10), line('b', 10)], 'a')).toBe(false);
    expect(hasWon([line('a', 10)], 'a')).toBe(false);
    expect(hasWon([], 'a')).toBe(false);
  });
});
