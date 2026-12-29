import type { Hit, HitRegistry } from '../combat/Hittable';
import type { BotTask } from '../game-modes/GameMode';
import type { Competitor } from '../game/Competitor';
import type { HitBody, PhysicsWorld } from '../physics/PhysicsWorld';
import { PlayerMovement } from '../player/PlayerMovement';
import { normalize, rotateByView, type Vec3 } from '../utils/MathUtils';
import { addSpread } from '../weapons/aiming';
import type { Shooter } from '../weapons/Projectile';
import type { ProjectileManager } from '../weapons/ProjectileManager';
import type { WeaponConfig } from '../weapons/WeaponConfig';
import { Bot, type Opponent } from './Bot';
import { BotArms } from './BotArms';
import type { BotConfig } from './BotConfig';
import type { NavGraph } from './NavGraph';

/** Metres in front of the bot where its drops appear. */
const MUZZLE_REACH = 0.3;
const HIT_RADIUS = 0.45;

/** A bot on this computer or on the game server. */
export type BotReference = Pick<Bot, 'competitor' | 'position'>;

export interface BotEvents {
  /** The bot is about to spray a player. */
  botWarned(bot: BotReference, target: Competitor): void;
  /** Online, also another player. */
  botFired(bot: BotReference, weapon: WeaponConfig): void;
}

export interface BotManagerOptions {
  config: BotConfig;
  /** One for every slot, in the order of the player's weapons. */
  weapons: readonly WeaponConfig[];
  /** Whether the weapon in a slot may be used in this match. */
  isAllowed(slot: number): boolean;
  /** The bots of this match. */
  competitors: readonly Competitor[];
  nav: NavGraph;
  physics: PhysicsWorld;
  registry: HitRegistry;
  projectiles: ProjectileManager;
  events: BotEvents;
  /** The hit is null if it was the rain. */
  onTagged(bot: Bot, hit: Hit | null): void;
  /** Returns the index of a point of `nav`. */
  chooseSpawn(bot: Bot): number;
  chooseTask(bot: Bot): BotTask | null;
  /** It has a flag or the duck, which is more important than going after someone. */
  isCarrying(competitor: Competitor): boolean;
  random: () => number;
}

interface Member {
  bot: Bot;
  body: HitBody;
  shooter: Shooter;
  /** How other bots see it. */
  asOpponent: Opponent;
}

/** Creates the bots, decides whose turn it is, and fires their weapons. */
export class BotManager {
  readonly bots: readonly Bot[];
  private readonly members: readonly Member[];
  /** Seconds before the next attack on each player, or on each bot that is spared. */
  private readonly groupRest = new Map<Competitor, number>();
  /** Seconds without attacks between bots, and without any. */
  private truceLeft = 0;
  private startLeft = 0;
  private readonly scratch: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(private readonly options: BotManagerOptions) {
    this.members = options.competitors.map((competitor, i) => this.createMember(competitor, i));
    this.bots = this.members.map(({ bot }) => bot);
  }

  step(players: readonly Opponent[], dt: number): void {
    const { config, events } = this.options;
    // Usually, only attacks on players are limited. Bots splash each other freely.
    const spared = [...players, ...(config.truceTime > 0 ? this.members.map(({ asOpponent }) => asOpponent) : [])];
    this.truceLeft = Math.max(0, this.truceLeft - dt);
    this.startLeft = Math.max(0, this.startLeft - dt);
    const isFighting = this.bots.some(({ target }) => target && !target.isPlayer);
    const turnsLeft = new Map<Competitor, number>();
    for (const { competitor } of spared) {
      // Peaceful bots never go for a player, but still for each other.
      const maxAttackers = competitor.isPlayer ? config.maxAttackers : Math.max(1, config.maxAttackers);
      const attackers = this.bots.filter((bot) => bot.target === competitor).length;
      const rest = attackers > 0 ? config.groupRestTime : Math.max(0, this.restLeft(competitor) - dt);
      this.groupRest.set(competitor, rest);
      const isTruce = competitor.isPlayer ? this.startLeft > 0 : this.truceLeft > 0 || isFighting;
      turnsLeft.set(competitor, !isTruce && (attackers > 0 || rest === 0) ? maxAttackers - attackers : 0);
    }
    const mayAttack = ({ competitor }: Opponent): boolean => (turnsLeft.get(competitor) ?? 1) > 0;

    for (const { asOpponent, bot } of this.members) asOpponent.attackable = !bot.isDown;
    const opponents = [...players, ...this.members.map(({ asOpponent }) => asOpponent)];

    for (const { bot, body, shooter } of this.members) {
      if (bot.isDown && !bot.competitor.isOut && bot.sincePhase >= config.respawnDelay) bot.spawn(this.options.chooseSpawn(bot));
      const before = bot.target;
      const task = this.options.chooseTask(bot);
      const mayPursue = !task?.urgent && !this.options.isCarrying(bot.competitor);
      const trigger = bot.step(opponents, mayAttack, task, mayPursue, dt);
      const { target } = bot;
      const turns = target && turnsLeft.get(target);
      if (target && target !== before && typeof turns === 'number') {
        turnsLeft.set(target, turns - 1);
        if (target.isPlayer) events.botWarned(bot, target);
        // This was the one fight between bots.
        else for (const other of turnsLeft.keys()) if (!other.isPlayer) turnsLeft.set(other, 0);
      }
      if (bot.arms.step(trigger, dt) > 0) this.fire(bot, shooter);
      body.setEnabled(!bot.isDown);
      body.moveTo(bot.centre(this.scratch));
    }
  }

  reset(): void {
    this.groupRest.clear();
    this.truceLeft = this.startLeft = this.options.config.truceTime;
    for (const { bot, body } of this.members) {
      bot.arms.reset();
      bot.spawn(this.options.chooseSpawn(bot));
      body.setEnabled(true);
      body.moveTo(bot.centre(this.scratch));
    }
  }

  /** New players get a rest first. */
  private restLeft(competitor: Competitor): number {
    return this.groupRest.get(competitor) ?? this.options.config.groupRestTime;
  }

  private createMember(competitor: Competitor, index: number): Member {
    const { config, weapons, isAllowed, nav, physics, registry, onTagged, isCarrying, random } = this.options;
    const character = config.characters[index]!;
    const walker = physics.createCharacter(config.radius, config.height, nav.points[0]!);
    const movement = new PlayerMovement(walker, config.movement);
    const arms = new BotArms(weapons, isAllowed, random);
    const tagged = (soaked: Bot, hit: Hit | null): void => {
      this.truceLeft = config.truceTime;
      onTagged(soaked, hit);
    };
    const bot = new Bot(competitor, character, config, movement, nav, physics.isClear, tagged, random, arms, isCarrying);
    const body = physics.createHitBody(HIT_RADIUS, config.height, bot.centre(this.scratch));
    registry.set(body.id, bot);
    return {
      bot,
      body,
      shooter: { id: competitor.id, side: competitor.side, bodyId: body.id, paint: competitor.team?.color },
      asOpponent: { competitor, position: movement.position, velocity: movement.velocity, attackable: true },
    };
  }

  private fire(bot: Bot, shooter: Shooter): void {
    const weapon = bot.arms.config;
    const { config, projectiles, random, events } = this.options;
    const { aimPoint, yaw } = bot;
    const { position } = bot.movement;
    const reach = rotateByView([0, 0, -MUZZLE_REACH], yaw, 0);
    const origin = { x: position.x + reach.x, y: position.y + config.eyeHeight, z: position.z + reach.z };
    // Fires where it faces, so someone who runs around it is not hit.
    const distance = Math.hypot(aimPoint.x - origin.x, aimPoint.z - origin.z);
    const drop = (weapon.projectileGravity * (distance / weapon.projectileSpeed) ** 2) / 2;
    const ahead = rotateByView([0, 0, -distance], yaw, 0);
    const direction = normalize({ x: ahead.x, y: aimPoint.y + drop - origin.y, z: ahead.z });
    projectiles.fire(weapon, origin, addSpread(direction, weapon.spread, random), shooter);
    events.botFired(bot, weapon);
  }
}
