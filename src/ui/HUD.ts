import { t, tText } from '../i18n/language';
import { shownName } from '../i18n/names';
import { TEAMS } from '../game/Competitor';
import { MATCH_CONFIG } from '../game/GameConfig';
import type { GameModeConfig, Standing } from '../game-modes/GameMode';
import type { WorldView } from '../game/WorldView';
import { headingTo } from '../bots/Bot';
import type { CarriedItems } from '../items/CarriedItems';
import { objectiveOf } from '../items/objective';
import { beyondRing, type Ring } from '../ring/SafeRing';
import type { ControlLabels } from '../input/ControlLabels';
import type { ColorName } from '../style/VisualStyle';
import type { Territory, ZoneConfig } from '../territory/Territory';
import type { Vec3 } from '../utils/MathUtils';
import type { Weapon } from '../weapons/Weapon';
import type { WeaponConfig } from '../weapons/WeaponConfig';
import type { WeaponManager } from '../weapons/WeaponManager';
import { WEAPON_ACTIONS } from '../input/bindings';
import { createIcon, standingName } from './dom';
import { WEAPON_ICONS } from './icons';
import './ui.css';

const LOW_LEVEL = 0.25;

function part(parent: HTMLElement, className: string, text = ''): HTMLElement {
  const node = document.createElement('div');
  node.className = className;
  node.textContent = text;
  parent.append(node);
  return node;
}

/** Also works if the animation is still running. */
function restartAnimation(node: HTMLElement, className: string): void {
  node.classList.remove(className);
  void node.offsetWidth;
  node.classList.add(className);
}

/** In-game overlay: crosshair, score, weapons, ammunition and messages. */
export class HUD {
  private readonly root: HTMLElement;
  private readonly wet: HTMLElement;
  private readonly message: HTMLElement;
  private readonly hitFrom: HTMLElement;
  private readonly warnedFrom: HTMLElement;
  private readonly crosshair: HTMLElement;
  private readonly bigCount: HTMLElement;
  private readonly score: HTMLElement;
  private readonly scoreLabel: HTMLElement;
  private readonly standings: HTMLElement;
  private readonly zones: HTMLElement;
  private readonly items: HTMLElement;
  private readonly arrow: HTMLElement;
  private readonly timer: HTMLElement;
  private readonly soundOff: HTMLElement;
  private readonly connection: HTMLElement;
  private readonly slots: readonly HTMLElement[];
  private readonly slotKeys: HTMLElement[] = [];
  private readonly name: HTMLElement;
  private readonly count: HTMLElement;
  private readonly tank: HTMLElement;
  private readonly fill: HTMLElement;
  private readonly status: HTMLElement;
  private refillHint = '';
  /** Last values shown, so that the page is only touched when something changed. */
  private readonly shown = new Map<string, unknown>();

  constructor(
    weapons: readonly WeaponConfig[],
    private readonly labels: ControlLabels,
    private readonly css: (color: ColorName) => string,
    /** A weapon was tapped. Only possible with touch controls. */
    onSlot: (slot: number) => void,
  ) {
    this.root = part(document.body, 'hud');
    this.wet = part(this.root, 'wet-overlay');
    this.hitFrom = part(this.root, 'hit-from');
    this.warnedFrom = part(this.root, 'warned-from');
    part(this.warnedFrom, 'warned-mark', '!');
    this.crosshair = part(this.root, 'crosshair');
    this.message = part(this.root, 'message');
    this.message.setAttribute('role', 'status');
    this.bigCount = part(this.root, 'big-count');
    this.standings = part(this.root, 'standings');
    this.zones = part(this.root, 'zone-bar');
    this.items = part(this.root, 'item-bar');
    this.arrow = part(this.root, 'objective');
    part(this.arrow, 'objective-arrow');
    part(this.arrow, 'objective-distance');
    const top = part(this.root, 'top-bar');
    const timePanel = part(top, 'score-panel');
    part(timePanel, 'score-label', t('Time'));
    this.timer = part(timePanel, 'timer-value');
    const scorePanel = part(top, 'score-panel');
    this.scoreLabel = part(scorePanel, 'score-label');
    this.score = part(scorePanel, 'score-value');
    this.soundOff = part(this.root, 'sound-off', '');
    this.connection = part(this.root, 'connection', t('Connection lost. Trying again...'));
    this.setConnected(true);

    const bar = part(this.root, 'weapon-bar');
    this.slots = weapons.map(({ id, name }, i) => {
      const slot = part(bar, 'weapon-slot');
      slot.addEventListener('pointerdown', () => onSlot(i));
      const icon = WEAPON_ICONS[id];
      this.slotKeys.push(part(slot, 'weapon-key'));
      if (icon) slot.append(createIcon(icon));
      part(slot, 'weapon-name', tText(name));
      return slot;
    });

    const panel = part(this.root, 'tank-panel');
    const heading = part(panel, 'tank-heading');
    this.name = part(heading, 'tank-name');
    this.count = part(heading, 'tank-count');
    this.tank = part(panel, 'tank');
    this.tank.setAttribute('role', 'meter');
    this.tank.setAttribute('aria-label', t('Ammunition'));
    this.fill = part(this.tank, 'tank-fill');
    this.status = part(panel, 'tank-status');
    this.setVisible(false);
    labels.follow(() => this.showControls());
  }

  private showControls(): void {
    const { labels } = this;
    const mute = labels.now('mute');
    this.soundOff.textContent = mute ? t('Sound off ({key})', { key: mute }) : t('Sound off');
    WEAPON_ACTIONS.forEach((action, i) => {
      const key = this.slotKeys[i];
      if (key) key.textContent = labels.now(action);
    });
    this.refillHint = labels.device === 'touch' ? t('Tap Refill') : t('Press {key} to refill', { key: labels.now('reload') });
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
  }

  setMode({ scoreLabel, items, ring }: GameModeConfig, zones: readonly ZoneConfig[]): void {
    this.scoreLabel.textContent = tText(scoreLabel);
    this.zones.replaceChildren();
    for (const { name } of zones) part(part(this.zones, 'zone', tText(name)), 'zone-symbol');
    this.shown.delete('zones');
    this.shown.delete('items');
    this.shown.delete('objective');
    this.shown.delete('ring');
    this.items.hidden = this.arrow.hidden = items === null && !ring;
  }

  setConnected(connected: boolean): void {
    this.connection.hidden = connected;
  }

  setMuted(muted: boolean): void {
    this.soundOff.hidden = !muted;
  }

  /** Floats a "+points" label up from the crosshair. */
  showPoints(gained: number): void {
    const popup = part(this.root, 'points-popup', `+${gained}`);
    // Pausing hides the HUD, which cancels the animation.
    for (const done of ['animationend', 'animationcancel']) popup.addEventListener(done, () => popup.remove());
  }

  /** Shows a short sentence for a moment. */
  showMessage(text: string): void {
    this.message.textContent = text;
    restartAnimation(this.message, 'message-shown');
  }

  /** The crosshair jumps when a shot has splashed something. */
  showHitMarker(): void {
    restartAnimation(this.crosshair, 'crosshair-hit');
  }

  /** Shows for a moment from where water came. 0 degrees is ahead, 90 to the right. */
  showHitFrom(degrees: number): void {
    this.hitFrom.style.setProperty('--angle', `${degrees}deg`);
    restartAnimation(this.hitFrom, 'hit-from-shown');
  }

  /** Shows for a moment where a bot is that is about to spray. */
  showWarnedFrom(degrees: number): void {
    this.warnedFrom.style.setProperty('--angle', `${degrees}deg`);
    restartAnimation(this.warnedFrom, 'warned-from-shown');
  }

  /** Shows a big number or word in the middle, for the countdown. */
  showCount(text: string): void {
    this.bigCount.textContent = text;
    restartAnimation(this.bigCount, 'big-count-shown');
  }

  /** Cheap to call every frame. */
  update(world: WorldView): void {
    const { weapons, you, match, wetness, mode, territory, items, ring } = world;
    this.showSlots(weapons);
    this.showWeapon(weapons.active, weapons.activeIndex);
    this.showScore(you.points);
    this.showTime(match.secondsLeft);
    this.showWetness(wetness.level);
    this.showStandings(mode.standings());
    if (territory) this.showZones(territory);
    if (items) this.showItems(items, world);
    if (ring) this.showRing(ring, world);
  }

  /** Who has the flags or the duck, and where to go. */
  private showItems(items: CarriedItems, world: WorldView): void {
    const { you, characters } = world;
    this.ifChanged('items', items.version, () => {
      this.items.replaceChildren();
      for (const { kind, team: id, carrier, isHome } of items.items) {
        const team = TEAMS.find((one) => one.id === id);
        const name = carrier === you.id ? 'You' : characters.find(({ competitor }) => competitor.id === carrier)?.competitor.name;
        const state = carrier !== null ? (name ? shownName(name) : t('Somebody')) : isHome ? (kind === 'duck' ? t('Waiting|duck') : t('At home|flag')) : t('On the ground');
        const row = part(this.items, 'item');
        part(row, 'standing-color').style.background = this.css(team?.color ?? 'toyYellow');
        part(row, 'item-name', team ? t('{symbol} Flag:', { symbol: team.symbol }) : t('Golden Duck:'));
        part(row, 'item-state', state);
      }
    });
    const goal = objectiveOf(you, items);
    const { x, z } = world.player.movement.position;
    this.showArrow(world, goal, goal ? Math.hypot(goal.x - x, goal.z - z) : 0);
  }

  /** How many are still dry, and the way out of the rain. */
  private showRing(ring: Readonly<Ring>, world: WorldView): void {
    const { you, characters, player } = world;
    const left = [you, ...characters.map(({ competitor }) => competitor)].filter(({ isOut }) => !isOut).length;
    const beyond = beyondRing(ring, player.movement.position);
    const isWet = !you.isOut && beyond > 0;
    this.ifChanged('ring', `${left}:${isWet}:${you.isOut}`, () => {
      const row = part(this.items, 'item');
      this.items.replaceChildren(row);
      part(row, 'item-name', t('Still dry:'));
      part(row, 'item-state', String(left));
      const note = isWet ? t('Get out of the rain!') : you.isOut ? t('You are watching') : '';
      if (note) part(part(this.items, 'item'), 'item-state', note);
    });
    // At the end there is no dry place to go to.
    this.showArrow(world, isWet && ring.radius > 0 ? { x: ring.x, y: 0, z: ring.z } : null, Math.ceil(beyond));
  }

  /** Points to a place, with the metres to go. Null hides it. */
  private showArrow({ player }: WorldView, goal: Readonly<Vec3> | null, distance: number): void {
    const degrees = goal ? player.camera.yaw - headingTo(player.movement.position, goal) : 0;
    // Rounded, so that the page is not touched for every picture.
    const [angle, metres] = [Math.round(degrees / 4) * 4, Math.round(distance)];
    this.ifChanged('objective', goal ? `${angle}:${metres}` : '', (shown) => {
      this.arrow.hidden = shown === '';
      this.arrow.style.setProperty('--angle', `${angle}deg`);
      this.arrow.querySelector('.objective-distance')!.textContent = `${metres} m`;
    });
  }

  private showStandings(standings: readonly Standing[]): void {
    const key = standings.map(({ name, points }) => `${name}:${points}`).join();
    this.ifChanged('standings', key, () => {
      this.standings.hidden = standings.length === 0;
      this.standings.replaceChildren();
      for (const { id, name, color, points, isYours } of standings) {
        const row = part(this.standings, isYours ? 'standing standing-yours' : 'standing');
        part(row, 'standing-color').style.background = this.css(color);
        row.append(standingName({ id, name }));
        part(row, 'standing-points', String(points));
      }
    });
  }

  /** Each area is filled with the colours of the teams, like a bar, and has the symbol of its holder. */
  private showZones(territory: Territory): void {
    this.ifChanged('zones', territory.version, () => {
      const [left, right] = TEAMS;
      [...this.zones.children].forEach((node, zone) => {
        const from = territory.share(zone, left.id) * 100;
        const to = 100 - territory.share(zone, right.id) * 100;
        const [a, b] = [this.css(left.color), this.css(right.color)];
        (node as HTMLElement).style.background = `linear-gradient(90deg, ${a} ${from}%, #fff ${from}% ${to}%, ${b} ${to}%)`;
        const holder = territory.holder(zone);
        (node as HTMLElement).dataset.holder = holder ?? '';
        node.querySelector('.zone-symbol')!.textContent = TEAMS.find(({ id }) => id === holder)?.symbol ?? '';
      });
    });
  }

  private showScore(points: number): void {
    this.ifChanged('score', points, () => (this.score.textContent = String(points)));
  }

  private showTime(secondsLeft: number): void {
    this.ifChanged('time', secondsLeft, () => {
      const seconds = String(secondsLeft % 60).padStart(2, '0');
      this.timer.textContent = `${Math.floor(secondsLeft / 60)}:${seconds}`;
      this.timer.classList.toggle('timer-low', secondsLeft <= MATCH_CONFIG.countdownSeconds);
    });
  }

  /** Water at the edges of the screen; 0 is dry, 1 is soaked. */
  private showWetness(level: number): void {
    this.ifChanged('wet', Math.round(level * 50) / 50, (wet) => (this.wet.style.opacity = String(wet)));
  }

  /** Only those that this match allows. */
  private showSlots(weapons: WeaponManager): void {
    const allowed = this.slots.map((_, i) => weapons.isAllowed(i));
    this.ifChanged('slots', allowed.join(), () => this.slots.forEach((node, i) => (node.hidden = !allowed[i])));
  }

  private showWeapon(weapon: Weapon, slot: number): void {
    const { config, isReloading, level } = weapon;
    this.ifChanged('slot', slot, () => {
      this.slots.forEach((node, i) => node.classList.toggle('weapon-active', i === slot));
      this.name.textContent = tText(config.name);
    });
    this.ifChanged('count', `${weapon.ammo} / ${config.ammoCapacity}`, (text) => (this.count.textContent = text));
    this.ifChanged('level', Math.ceil(level * 100), (percent) => {
      this.fill.style.width = `${percent}%`;
      this.tank.setAttribute('aria-valuenow', String(percent));
    });
    const low = level <= LOW_LEVEL && !isReloading;
    this.ifChanged('low', low, () => this.tank.classList.toggle('tank-low', low));
    const status = isReloading ? t('Refilling...') : low ? this.refillHint : '';
    this.ifChanged('status', status, () => (this.status.textContent = status));
    this.ifChanged('charge', Math.round(weapon.charge * 40) / 40, (charge) =>
      this.crosshair.style.setProperty('--charge', `${charge * 360}deg`),
    );
  }

  private ifChanged<T>(key: string, value: T, apply: (value: T) => void): void {
    if (this.shown.get(key) === value) return;
    this.shown.set(key, value);
    apply(value);
  }
}
