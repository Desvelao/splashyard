import { headingTo, type Bot, type Opponent } from '../bots/Bot';
import { armBots, BOT_CONFIG, type BotConfig } from '../bots/BotConfig';
import { BotManager, type BotEvents } from '../bots/BotManager';
import { NavGraph } from '../bots/NavGraph';
import { BOTS_SIDE, PLAYER_SIDE, type HitRegistry, type Hittable } from '../combat/Hittable';
import { findPass } from '../combat/findPass';
import { resolveImpact } from '../combat/resolveImpact';
import type { GameMode, GameModeConfig, Present } from '../game-modes/GameMode';
import { CarriedItems, type CarriedItem, type ItemChange } from '../items/CarriedItems';
import type { MapConfig } from '../maps/MapConfig';
import { addMapColliders } from '../maps/mapColliders';
import { chooseSpawn, farthestPlace } from '../maps/spawns';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { PlayerController } from '../player/PlayerController';
import type { MoveInput } from '../player/PlayerMovement';
import { PlayerSim, type PlayerEvents } from '../player/PlayerSim';
import { PlayerWetness } from '../player/PlayerWetness';
import { beyondRing, RING_CONFIG, SafeRing } from '../ring/SafeRing';
import type { ColorName } from '../style/VisualStyle';
import { findHunted } from '../targets/HuntedTarget';
import type { Target } from '../targets/Target';
import { TargetManager } from '../targets/TargetManager';
import { Territory } from '../territory/Territory';
import type { Vec3 } from '../utils/MathUtils';
import type { Projectile, RayHit } from '../weapons/Projectile';
import { ProjectileManager } from '../weapons/ProjectileManager';
import type { WeaponInput, WeaponManager } from '../weapons/WeaponManager';
import { PLAYER_WEAPONS } from '../weapons/weapons';
import { BOT_WEAPONS } from '../weapons/weapons/botWeapons';
import { Competitor, PLAYER_ID, smallerTeam, TEAMS, type TeamId } from './Competitor';
import { MATCH_CONFIG, PLAYER_CONFIG } from './GameConfig';
import { STEP } from './GameLoop';
import type { GameOptions } from './GameOptions';
import { Match } from './Match';
import type { WorldView } from './WorldView';

/** What happened in the rules, for sound, effects and the HUD to show. */
export interface GameEvents extends BotEvents, PlayerEvents {
  /** Any shot, by anyone. */
  projectileFired(projectile: Projectile): void;
  /**
   * `affected` lists the balloons, ducks and characters that got wet.
   * `leavesMark` is false where a spot of paint would not be visible or in the way.
   */
  projectileLanded(hit: RayHit, projectile: Projectile, affected: readonly Hittable[], leavesMark: boolean): void;
  projectileExpired(projectile: Projectile): void;
  targetDown(target: Target, by: Competitor): void;
  /** `from` is where the opponent stands. */
  playerHit(from: Readonly<Vec3>, victim: Competitor): void;
  /** Someone got soaked and leaves, for a moment or for good. `by` is null if it was the rain, `thing` is where it happened. */
  soaked(victim: Competitor, by: Competitor | null, points: number, thing: Hittable): void;
  /** A second of the countdown before the match has begun. */
  intro(secondsLeft: number): void;
  matchStarted(): void;
  /** One of the last seconds of the match has begun. */
  countdown(secondsLeft: number): void;
  matchEnded(): void;
  /** Somebody took, lost, saved or brought home a flag or the golden duck. `by` is null if it went home by itself. */
  itemChanged(change: ItemChange, item: CarriedItem, by: Competitor | null): void;
}

/** A person who takes part. */
export interface HumanConfig {
  id: string;
  name: string;
  /** Used when there are no teams. */
  color: ColorName;
  /** Chosen automatically if missing. */
  team?: TeamId;
  /** Source of the spread of this person's shots. */
  random?: () => number;
}

export interface WorldOptions extends Pick<GameOptions, 'bots' | 'matchSeconds'> {
  /** The player's favourite weapon. */
  startWeapon?: string;
  /** Ids of the weapons that people and bots may use. All if missing. */
  weapons?: readonly string[];
  /** Direct hits depend on where they land: head, body, arms or legs. Off if missing. */
  hitZones?: boolean;
  /** The colour of a single player when there are no teams. */
  playerColor?: ColorName;
  /** How the bots behave. The easy ones if missing. */
  botConfig?: BotConfig;
  /** Everyone who plays. Without this, one person plays at this computer. */
  humans?: readonly HumanConfig[];
}

/** A person in the world. */
export interface Human {
  readonly sim: PlayerSim;
  readonly wetness: PlayerWetness;
  readonly asOpponent: Opponent;
}

/** Where a tile of a zone may lie, in metres above the ground plane. */
const TILE_SEARCH_FROM = 1;
const TILE_MAX_HEIGHT = 0.3;

/** Where a shot bursts in the air there is no surface. No body has this number. */
const NO_BODY = -1;
const UP: Readonly<Vec3> = { x: 0, y: 1, z: 0 };

/** The same on every computer, so that tiles have the same numbers everywhere. Needs the map's colliders. */
export function createTerritory(map: MapConfig, physics: PhysicsWorld): Territory {
  return new Territory(map.zones, (x, z) => {
    const y = physics.groundBelow({ x, y: TILE_SEARCH_FROM, z }, TILE_SEARCH_FROM + 0.1);
    return y !== null && y < TILE_MAX_HEIGHT ? y : null;
  });
}

/** All rules and state of a match. Knows nothing about rendering, sound, input devices or networks. */
export class GameWorld implements WorldView {
  readonly projectiles: ProjectileManager;
  readonly targets: TargetManager;
  readonly bots: BotManager;
  readonly nav: NavGraph;
  readonly territory: Territory | null;
  readonly items: CarriedItems | null;
  readonly ring: SafeRing | null;
  readonly mode: GameMode;
  readonly match: Match;
  private readonly everyone: Competitor[];
  private readonly people: Human[] = [];
  private readonly registry: HitRegistry = new Map();

  constructor(
    private readonly map: MapConfig,
    private readonly modeConfig: GameModeConfig,
    private readonly physics: PhysicsWorld,
    private readonly events: GameEvents,
    private readonly options: WorldOptions,
    private readonly random: () => number = Math.random,
  ) {
    this.match = new Match(options.matchSeconds ?? modeConfig.minutes * 60, modeConfig.introSeconds);
    const humans = options.humans ?? [{ id: PLAYER_ID, name: 'You', color: options.playerColor ?? 'toyRed', team: 'blue' }];
    this.everyone = createCompetitors(modeConfig, humans, options.bots ?? modeConfig.bots);

    const level = options.botConfig ?? BOT_CONFIG;
    // Otherwise the bots would soak each other long before the rain comes.
    const botConfig = modeConfig.knockout ? { ...level, truceTime: RING_CONFIG.truceSeconds } : level;

    addMapColliders(map, physics);
    // The queries below need the colliders in place.
    physics.step(STEP);
    this.territory = modeConfig.territory ? createTerritory(map, physics) : null;
    this.items = modeConfig.items && new CarriedItems(modeConfig.items, map);
    // Spawn points come first, so that their numbers are the same in both lists.
    const places = [
      ...map.spawns.map(({ position: [x, , z] }) => ({ x, y: 0, z })),
      ...map.waypoints.map(([x, y, z]) => ({ x, y, z })),
      ...map.zones.map(({ centre: [x, z] }) => ({ x, y: 0, z })),
      ...[map.flags.blue, map.flags.orange, map.duck].map(([x, y, z]) => ({ x, y, z })),
    ];
    this.nav = new NavGraph(places, physics, map.meetingPoints?.map(([x, y, z]) => ({ x, y, z })));
    const middles = [...map.zones.map(({ centre: [x, z] }) => ({ x, y: 0, z })), { x: map.duck[0], y: 0, z: map.duck[2] }];
    this.ring = modeConfig.ring ? new SafeRing(middles, places, random) : null;
    this.targets = new TargetManager(modeConfig.targets ? map.targets : [], physics, this.registry, (target, hit) => {
      const by = this.competitor(hit.by);
      by.targets++;
      this.mode.targetDown(by, target.points);
      events.targetDown(target, by);
    });
    this.mode = modeConfig.create(modeConfig, {
      competitors: this.everyone,
      territory: this.territory,
      items: this.items,
      ring: this.ring,
      hunted: findHunted(this.targets.targets, places, physics.isClear),
      shotSpeed: (bot) => this.bots.bots.find(({ competitor }) => competitor === bot)!.arms.config.projectileSpeed,
      present: () => this.present(),
      dropPlace: (position) => this.nav.points[this.nav.nearest(position)]!,
      itemChanged: (change, item, by) => events.itemChanged(change, item, by === null ? null : this.competitor(by)),
      random,
    });
    this.projectiles = new ProjectileManager(
      physics.rayCast,
      {
        onFire: (projectile) => events.projectileFired(projectile),
        onHit: (hit, projectile) => this.projectileLanded(hit, projectile),
        findPass: (projectile, from, to) => findPass(projectile, from, to, this.registry.values(), physics.isClear),
        onExpire: (projectile) => this.projectileExpired(projectile),
      },
      PLAYER_WEAPONS[0]!,
      random,
    );
    for (const competitor of this.everyone) {
      if (!competitor.isPlayer) continue;
      const human = humans.find(({ id }) => id === competitor.id);
      this.createHuman(competitor, human?.random ?? random);
    }
    this.bots = new BotManager({
      config: botConfig,
      weapons: BOT_WEAPONS.map((weapon) => armBots(weapon, botConfig)),
      isAllowed: (slot) => options.weapons?.includes(PLAYER_WEAPONS[slot]!.id) ?? true,
      competitors: this.everyone.filter(({ isPlayer }) => !isPlayer),
      nav: this.nav,
      physics,
      registry: this.registry,
      projectiles: this.projectiles,
      events,
      onTagged: (bot, hit) => this.countSoak(bot.competitor, hit?.by ?? null, bot),
      chooseSpawn: (bot) => this.chooseSpawn(bot.competitor),
      chooseTask: (bot) => this.mode.botTask(bot.competitor, bot.movement.position),
      isCarrying: ({ id }) => Boolean(this.items?.carriedBy(id)),
      random,
    });
    this.reset();
  }

  get competitors(): readonly Competitor[] {
    return this.everyone;
  }

  get humans(): readonly Human[] {
    return this.people;
  }

  get characters(): readonly Bot[] {
    return this.bots.bots;
  }

  // The first person is the one at this computer.

  get you(): Competitor {
    return this.first.sim.competitor;
  }

  get player(): PlayerController {
    return this.first.sim.controller;
  }

  get weapons(): WeaponManager {
    return this.first.sim.weapons;
  }

  get wetness(): PlayerWetness {
    return this.first.wetness;
  }

  /** One step of a match with a single person. */
  step(move: MoveInput, weaponInput: WeaponInput, dt: number): void {
    if (this.match.phase === 'running') this.first.sim.step(move, weaponInput, dt);
    this.advance(dt);
  }

  /** Moves everything except the people, who are moved by their `PlayerSim`. */
  advance(dt: number): void {
    const { match, events } = this;
    switch (match.phase) {
      case 'over':
        return;
      case 'intro': {
        const before = match.introSecondsLeft;
        match.step(dt);
        if (match.phase !== 'intro') events.matchStarted();
        else if (match.introSecondsLeft < before) events.intro(match.introSecondsLeft);
        return;
      }
      case 'running':
        this.play(dt);
        this.tick(dt);
    }
  }

  /** Starts over with everything back in place. */
  reset(): void {
    for (const competitor of this.everyone) competitor.reset();
    this.mode.reset();
    this.ring?.reset();
    this.limitCarriers();
    this.projectiles.clear();
    this.targets.reset();
    for (const human of this.people) this.prepare(human);
    this.bots.reset();
    this.match.reset();
    this.physics.step(STEP);
  }

  /** Someone joins, also in the middle of a match. */
  addHuman({ id, name, color, team, random = this.random }: HumanConfig): Human {
    const side = TEAMS.find((one) => one.id === team) ?? smallerTeam(this.everyone);
    const competitor = this.modeConfig.teams
      ? new Competitor(id, name, side.color, true, side.id, side)
      : new Competitor(id, name, color, true, id, null);
    competitor.isOut = this.modeConfig.knockout && this.match.phase !== 'intro';
    this.everyone.push(competitor);
    const human = this.createHuman(competitor, random);
    this.prepare(human);
    return human;
  }

  removeHuman(id: string): void {
    const index = this.people.findIndex(({ sim }) => sim.competitor.id === id);
    const human = this.people[index];
    if (!human) return;
    human.sim.competitor.hasLeft = true;
    // Bots that are warning, spraying or following stop at once.
    human.asOpponent.attackable = false;
    this.registry.delete(human.sim.body.id);
    human.sim.remove();
    this.people.splice(index, 1);
  }

  private get first(): Human {
    return this.people[0]!;
  }

  private createHuman(competitor: Competitor, random: () => number): Human {
    const { physics, events } = this;
    const { height, wetness: wetnessConfig } = PLAYER_CONFIG;
    const respawn = (): void => this.spawn(human);
    const sim = new PlayerSim(competitor, this.map, physics, this.projectiles, events, respawn, random, this.options.weapons);
    const { movement } = sim.controller;
    const wetness = new PlayerWetness(
      competitor.side,
      competitor.id,
      wetnessConfig,
      () => movement.position,
      height / 2,
      (hit) => {
        if (hit.slow) movement.slow(hit.slow.factor, hit.slow.seconds);
        events.playerHit(this.positionOf(hit.by), competitor);
      },
      (hit) => {
        this.countSoak(competitor, hit?.by ?? null, wetness);
        sim.weapons.releaseTrigger();
        // Whoever is out stays there and watches.
        if (competitor.isOut) wetness.isAway = true;
        else respawn();
      },
    );
    this.registry.set(sim.body.id, wetness);
    const human: Human = {
      sim,
      wetness,
      asOpponent: { competitor, position: movement.position, velocity: movement.velocity, attackable: true },
    };
    this.people.push(human);
    return human;
  }

  private prepare(human: Human): void {
    this.spawn(human);
    human.wetness.reset();
    human.wetness.isAway = human.sim.competitor.isOut;
    human.sim.weapons.reset(this.modeConfig.startWeapon ?? this.options.startWeapon);
    human.sim.updateBody();
  }

  private play(dt: number): void {
    this.targets.step(dt);
    for (const { asOpponent, wetness } of this.people) asOpponent.attackable = !wetness.isDown;
    this.bots.step(this.people.map(({ asOpponent }) => asOpponent), dt);
    this.projectiles.step(dt);
    for (const { sim, wetness } of this.people) {
      wetness.step(dt);
      sim.body.setEnabled(!wetness.isAway);
      sim.updateBody();
    }
    this.rain(dt);
    this.mode.step(dt);
    this.limitCarriers();
    this.physics.step(dt);
  }

  /** Everybody outside the circle gets wetter. */
  private rain(dt: number): void {
    const { ring, match } = this;
    if (!ring) return;
    ring.update(match.progress);
    const share = dt / RING_CONFIG.soakSeconds;
    for (const { sim, wetness, asOpponent } of this.people) {
      if (sim.competitor.isOut) continue;
      if (beyondRing(ring, asOpponent.position) > 0) wetness.rain(share);
      else if (wetness.isAway) wetness.rain(dt / RING_CONFIG.awaySeconds);
    }
    for (const bot of this.bots.bots) if (beyondRing(ring, bot.position) > 0) bot.rain(share);
  }

  private limitCarriers(): void {
    for (const { sim } of this.people) sim.mayRun = !this.items?.carriedBy(sim.competitor.id);
  }

  private tick(dt: number): void {
    const { match, events } = this;
    const before = match.secondsLeft;
    if (this.mode.isDecided()) match.finish();
    else match.step(dt);
    if (match.isOver) events.matchEnded();
    else if (match.secondsLeft < before && match.secondsLeft <= MATCH_CONFIG.countdownSeconds) {
      events.countdown(match.secondsLeft);
    }
  }

  private projectileLanded(hit: RayHit, projectile: Projectile): void {
    const leavesPaint = projectile.weapon.effects.some((effect) => effect.type === 'mark');
    const inZone = leavesPaint && this.mode.painted(this.competitor(projectile.shooter.id), hit.point);
    const affected = resolveImpact(hit, projectile, this.registry, this.physics.isClear, this.options.hitZones);
    this.events.projectileLanded(hit, projectile, affected, !inZone && affected.length === 0 && hit.bodyId !== NO_BODY);
  }

  /** Shots with an area also splash things nearby if they burst in the air. All others just disappear. */
  private projectileExpired(projectile: Projectile): void {
    const { burstsInAir, effects } = projectile.weapon;
    if (burstsInAir && effects.some(({ type }) => type === 'area')) {
      this.projectileLanded({ point: { ...projectile.position }, normal: UP, bodyId: NO_BODY }, projectile);
    } else this.events.projectileExpired(projectile);
  }

  private countSoak(victim: Competitor, byId: string | null, thing: Hittable): void {
    const by = byId === null ? null : this.competitor(byId);
    const before = by?.points ?? 0;
    victim.timesSoaked++;
    if (by) by.soaks++;
    this.mode.soaked(by, victim);
    this.events.soaked(victim, by, (by?.points ?? 0) - before, thing);
  }

  private positionOf(id: string): Readonly<Vec3> {
    // Also somebody who has gone away after the shot.
    const everybody = [...this.people.map(({ asOpponent }) => asOpponent), ...this.present()];
    return everybody.find(({ competitor }) => competitor.id === id)?.position ?? { x: 0, y: 0, z: 0 };
  }

  private spawn({ sim }: Human): void {
    const index = this.modeConfig.fixedStart ? 0 : this.chooseSpawn(sim.competitor);
    const spawn = this.map.spawns[index];
    if (spawn) {
      sim.controller.spawn(spawn);
      return;
    }
    const place = this.nav.points[index]!;
    const middle = { x: 0, y: 0, z: 0 };
    sim.controller.spawn({ position: [place.x, place.y + 0.05, place.z], yaw: headingTo(place, middle), team: 'blue' });
  }

  /** The index of a point of `nav`, which begins with the spawn points of the map. */
  private chooseSpawn(who: Competitor): number {
    const others = this.present().filter(({ competitor }) => competitor !== who);
    // There are not enough spawn points for everybody to begin alone.
    if (this.modeConfig.knockout) return farthestPlace(this.nav.points, others.map(({ position }) => position), this.random);
    return chooseSpawn(
      this.map.spawns,
      who.team?.id ?? null,
      others.filter(({ competitor }) => competitor.side !== who.side).map(({ position }) => position),
      others.filter(({ competitor }) => competitor.side === who.side).map(({ position }) => position),
      this.random,
    );
  }

  /** Everyone who is on the map right now. */
  private present(): readonly Present[] {
    return [
      ...this.people.filter(({ wetness }) => !wetness.isAway).map(({ asOpponent }) => asOpponent),
      // Missing while the world is being built.
      ...(this.bots?.bots.filter((bot) => !bot.isDown) ?? []),
    ];
  }

  private competitor(id: string): Competitor {
    return this.everyone.find((competitor) => competitor.id === id) ?? this.everyone[0]!;
  }
}

/** People come first. Bots fill up the smaller team. */
function createCompetitors(
  { teams, botsTogether }: GameModeConfig,
  humans: readonly HumanConfig[],
  bots: number,
): Competitor[] {
  const everyone: Competitor[] = [];
  for (const { id, name, color, team } of humans) {
    const own = TEAMS.find((one) => one.id === team) ?? smallerTeam(everyone);
    // Without teams, everyone plays alone. In practice, the side has a fixed name.
    const side = botsTogether ? PLAYER_SIDE : id;
    everyone.push(
      teams
        ? new Competitor(id, name, own.color, true, own.id, own)
        : new Competitor(id, name, color, true, side, null),
    );
  }
  for (const { name, look } of BOT_CONFIG.characters.slice(0, bots)) {
    const team = smallerTeam(everyone);
    everyone.push(
      teams
        ? new Competitor(name, name, team.color, false, team.id, team)
        : new Competitor(name, name, look.color, false, botsTogether ? BOTS_SIDE : name, null),
    );
  }
  return everyone;
}
