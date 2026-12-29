import { t } from '../i18n/language';
import { shownName } from '../i18n/names';
import type { SoundName } from '../audio/sounds';
import type { AudioManager } from '../audio/AudioManager';
import { Bot, headingTo } from '../bots/Bot';
import type { BotReference } from '../bots/BotManager';
import type { Hittable } from '../combat/Hittable';
import type { FallenDarts } from '../effects/FallenDarts';
import type { PaintMarks } from '../effects/PaintMarks';
import type { CarriedItem, ItemChange } from '../items/CarriedItems';
import { itemMessage } from '../items/itemMessage';
import type { ParticleBurst, ParticleManager } from '../effects/ParticleManager';
import type { ColorName } from '../style/VisualStyle';
import { Target } from '../targets/Target';
import type { HUD } from '../ui/HUD';
import { clamp, type Vec3 } from '../utils/MathUtils';
import type { PlayerController } from '../player/PlayerController';
import type { Shot } from '../weapons/aiming';
import type { Projectile, RayHit } from '../weapons/Projectile';
import type { WeaponConfig } from '../weapons/WeaponConfig';
import type { Competitor } from './Competitor';
import type { NetEvents } from '../net/NetWorld';

/** Impacts further away than this are silent. */
const HEARING_DISTANCE = 25;
/** Fainter than this, a sound is not worth making. */
const FAINTEST = 0.01;
/** Metres from which on a sound comes fully from its side. Closer, it is heard more with both ears. */
const FULL_PAN_DISTANCE = 3;
/** Never only on one side, which is unpleasant with headphones. */
const WIDEST_PAN = 0.8;
const UP: Vec3 = { x: 0, y: 1, z: 0 };
const DUST_BURST: ParticleBurst = { colors: ['white', 'sand'], count: 8, speed: 1.3, size: 0.05, lifetime: 0.4, gravity: 1 };
const CONFETTI: ParticleBurst = {
  colors: ['toyYellow', 'pink', 'toyBlue', 'toyGreen'],
  count: 22,
  speed: 6,
  size: 0.06,
  lifetime: 1.6,
  gravity: 5,
  confetti: true,
};
const WATER_BURST: ParticleBurst = { colors: ['water', 'white'], count: 20, speed: 2, size: 0.035, lifetime: 0.5 };

export interface FeedbackServices {
  audio: AudioManager;
  hud: HUD;
  particles: ParticleManager;
  marks: PaintMarks;
  fallen: FallenDarts;
  player(): PlayerController;
  you(): Competitor;
  onMatchEnd(): void;
}

/** Turns game events into sound, particles and HUD messages. Never changes the rules. */
export class Feedback implements NetEvents {
  private readonly audio: AudioManager;
  private readonly hud: HUD;
  private readonly particles: ParticleManager;
  private readonly marks: PaintMarks;
  private stopRefillSound: () => void = () => {};

  constructor(private readonly services: FeedbackServices) {
    ({ audio: this.audio, hud: this.hud, particles: this.particles, marks: this.marks } = services);
  }

  jumped(): void {
    this.audio.play('jump');
  }

  bounced(): void {
    this.audio.play('boing');
  }

  enteredWater(position: Readonly<Vec3>): void {
    this.audio.play('bigSplash', { volume: 0.5 });
    this.particles.splash({ x: position.x, y: position.y + 0.5, z: position.z }, UP, WATER_BURST);
  }

  landed({ x, y, z }: Readonly<Vec3>, speed: number): void {
    this.audio.play('land', { volume: clamp(speed / 14, 0.2, 1) });
    this.particles.splash({ x, y: y + 0.05, z }, UP, DUST_BURST);
  }

  weaponFired({ fireSound, muzzleBurst, projectileColors }: WeaponConfig, { origin, direction, color }: Shot): void {
    if (fireSound !== 'spray') this.audio.play(fireSound);
    this.particles.splash(origin, direction, muzzleBurst, muzzleBurst.matchProjectile ? (color ? [color] : projectileColors) : undefined);
  }

  weaponSwitched(): void {
    // The refill pauses while another weapon is in hand.
    this.stopRefillSound();
    this.audio.play('switch');
  }

  reloadStarted({ reloadSound }: WeaponConfig): void {
    this.stopRefillSound = this.audio.play(reloadSound);
  }

  projectileFired(): void {}

  projectileLanded(
    { point, normal }: RayHit,
    projectile: Projectile,
    affected: readonly Hittable[],
    leavesMark: boolean,
  ): void {
    this.burst(point, normal, projectile);
    if (leavesMark) {
      for (const effect of projectile.weapon.effects) {
        if (effect.type === 'mark') this.marks.add(point, normal, projectile.color, effect.radius, effect.seconds);
      }
    }
    for (const effect of projectile.weapon.effects) {
      if (effect.type !== 'drop') continue;
      this.services.fallen.add(point, normal, projectile.velocity, projectile.color, projectile.weapon.projectileRadius, effect.seconds);
    }
    this.playAt(projectile.weapon.impactSound, point);
    if (projectile.shooter.id !== this.services.you().id) return;
    for (const thing of affected) this.splashed(thing instanceof Target || thing instanceof Bot ? thing.soaked : 1);
  }

  /** Your shot has made something wet. `level` is how wet it is now, from 0 to 1. */
  splashed(level: number): void {
    this.hud.showHitMarker();
    // The pitch rises as something gets wetter.
    if (level < 1) this.audio.play('bloop', { pitch: 1 + level });
  }

  projectileExpired(projectile: Projectile): void {
    if (!projectile.weapon.burstsInAir) return;
    this.burst(projectile.position, UP, projectile);
    this.playAt(projectile.weapon.impactSound, projectile.position);
  }

  targetDown(target: Target, by: Competitor): void {
    const sound = target.placement.kind === 'balloon' ? 'pop' : 'quack';
    if (by === this.services.you()) {
      this.hud.showPoints(target.points);
      this.audio.play(sound);
      this.audio.play('chime');
    } else this.playAt(sound, target.centre({ x: 0, y: 0, z: 0 }));
    this.celebrate(target, target.placement.color);
  }

  botWarned(bot: BotReference, target: Competitor): void {
    if (target !== this.services.you()) return;
    this.playAt('hey', bot.position);
    this.hud.showWarnedFrom(this.angleTo(bot.position));
  }

  botFired(bot: BotReference, { fireSound }: WeaponConfig): void {
    // The hiss of a water gun is only for your own.
    this.playAt(fireSound === 'spray' ? 'squirt' : fireSound, bot.position);
  }

  soaked(victim: Competitor, by: Competitor | null, points: number, thing: Hittable): void {
    if (victim.isPlayer) {
      const name = by && shownName(by.name);
      if (!victim.isOut) this.hud.showMessage(name ? t('Splash! {name} soaked you. Off you go again!', { name }) : t('The rain has soaked you. Off you go again!'));
      else this.hud.showMessage(name ? t('Splash! {name} soaked you. Now you can walk around and watch.', { name }) : t('The rain has soaked you. Now you can walk around and watch.'));
      this.audio.play('bigSplash');
      return;
    }
    this.celebrate(thing, victim.color);
    if (!by?.isPlayer) {
      if (victim.isOut) this.hud.showMessage(t('{name} is out!', { name: shownName(victim.name) }));
      this.playAt('giggle', thing.centre({ x: 0, y: 0, z: 0 }));
      return;
    }
    if (points > 0) this.hud.showPoints(points);
    this.hud.showMessage(t('You soaked {name}!', { name: shownName(victim.name) }));
    this.audio.play('giggle');
    this.audio.play('chime');
  }

  playerHit(from: Readonly<Vec3>, victim: Competitor): void {
    if (victim !== this.services.you()) return;
    this.audio.play('drip');
    this.hud.showHitFrom(this.angleTo(from));
  }

  itemChanged(change: ItemChange, item: CarriedItem, by: Competitor | null): void {
    const you = this.services.you();
    const isYou = by === you;
    this.hud.showMessage(itemMessage(change, item, by, you));
    // Everybody else has bad news when you have good ones.
    const isGood =
      item.kind === 'duck' ? (change === 'taken') === isYou : (item.team === you.team?.id) === (change === 'returned' || change === 'dropped');
    if (change !== 'scored') {
      this.audio.play(isGood ? 'itemTaken' : 'itemLost');
      return;
    }
    this.audio.play(isGood ? 'flagScored' : 'itemLost');
    if (!isYou) return;
    this.hud.showPoints(1);
    const { x, y, z } = this.services.player().movement.position;
    this.particles.splash({ x, y: y + 2, z }, UP, CONFETTI);
  }

  intro(secondsLeft: number): void {
    this.hud.showCount(String(secondsLeft));
    this.audio.play('tick');
  }

  matchStarted(): void {
    this.hud.showCount(t('Splash!'));
    this.audio.play('chime');
  }

  countdown(): void {
    this.audio.play('tick');
  }

  matchEnded(): void {
    this.audio.play('fanfare');
    this.services.onMatchEnd();
  }

  /** Degrees to the right of the view. */
  private angleTo(point: Readonly<Vec3>): number {
    const { movement, camera } = this.services.player();
    return camera.yaw - headingTo(movement.position, point);
  }

  private celebrate(thing: Hittable, color: ColorName): void {
    this.particles.splash(thing.centre({ x: 0, y: 0, z: 0 }), UP, {
      colors: [color, 'water', 'white'],
      count: 18,
      speed: 4,
      size: 0.08,
      lifetime: 0.8,
    });
    this.particles.splash(thing.centre({ x: 0, y: 0, z: 0 }), UP, { ...CONFETTI, colors: [color, ...CONFETTI.colors] });
  }

  private burst(point: Vec3, normal: Vec3, { weapon, color }: Projectile): void {
    for (const effect of weapon.effects) {
      if (effect.type === 'splash') {
        this.particles.splash(point, normal, effect, effect.matchProjectile ? [color] : effect.colors);
      }
    }
  }

  private playAt(sound: SoundName, point: Readonly<Vec3>): void {
    const { x, y, z } = this.services.player().movement.position;
    const distance = Math.hypot(point.x - x, point.y - y, point.z - z);
    const volume = clamp(1 - distance / HEARING_DISTANCE, 0, 1) ** 2;
    if (volume < FAINTEST) return;
    const side = Math.sin((this.angleTo(point) * Math.PI) / 180);
    const pan = side * WIDEST_PAN * Math.min(1, Math.hypot(point.x - x, point.z - z) / FULL_PAN_DISTANCE);
    this.audio.play(sound, { volume, pan, pitch: 0.85 + Math.random() * 0.3 });
  }
}
