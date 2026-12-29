import { t, tText } from '../i18n/language';
import { MAX_BOTS } from '../bots/BotConfig';
import type { GameModeConfig } from '../game-modes/GameMode';
import { allowedWeapons, chosenWeapons, presetName, presetOf, weaponsName, WEAPON_IDS, type WeaponChoice, type WeaponRules } from '../weapons/weaponRules';
import { WEAPONS_BY_ID } from '../weapons/weapons';
import { box, button, Check, Chooser, element, setText } from './dom';

export interface MatchChoice {
  /** Null for the usual number of the game. */
  botCount: number | null;
  weapons: WeaponChoice;
  /** Hits depend on where they land. */
  hitZones: boolean;
}

const OWN = 'own';
const USUAL = 'usual';
const COUNTS = [
  { id: USUAL, name: t('Usual') },
  ...Array.from({ length: MAX_BOTS + 1 }, (_, count) => ({ id: String(count), name: String(count) })),
];

const nameOf = (id: string): string => tText(WEAPONS_BY_ID.get(id)!.name);

/** Such as "3 bots, Only water, hits by zone". `level` comes after the bots. */
export function describeChoice({ botCount, weapons, hitZones }: MatchChoice, rules: WeaponRules, level = ''): string {
  const bots = botCount === null ? t('Usual bots') : botCount === 0 ? t('No bots') : botCount === 1 ? t('1 bot') : t('{count} bots', { count: botCount });
  return `${bots}${level}, ${weaponsName(rules, weapons)}${hitZones ? `, ${t('hits by zone')}` : ''}`;
}

/** Number of bots, allowed weapons, and whether it counts where a hit lands. They take the place of the other choices, so that small screens have room. */
export class MatchOptions {
  readonly root: HTMLElement;
  /** Belongs among the other choices. */
  readonly opener = button('button options-button', '', () => this.open());
  private readonly part = box('match-options');
  private readonly heading = element('h2', '', t('Bots and weapons'));
  private readonly count: Chooser;
  private readonly presets = box('');
  private presetChooser: Chooser | null = null;
  private readonly checks = new Map<string, Check>();
  private readonly own = box('weapon-checks');
  private readonly zones = new Check(t('Where a hit lands counts'), (hitZones) => this.change({ hitZones }));
  private readonly note = element('p', 'hint');
  private choice: MatchChoice = { botCount: null, weapons: null, hitZones: false };
  private rules: WeaponRules | null = null;

  constructor(
    private readonly id: string,
    private readonly main: HTMLElement,
    private readonly onChange: (choice: MatchChoice) => void,
    /** Choices that only this place offers. */
    ...more: HTMLElement[]
  ) {
    this.count = new Chooser(`${id}-count`, t('Number of bots'), COUNTS, COUNTS.length, (count) =>
      this.change({ botCount: count === USUAL ? null : Number(count) }),
    );
    for (const weapon of WEAPON_IDS) {
      const check = new Check(nameOf(weapon), (on) => this.toggle(weapon, on));
      this.checks.set(weapon, check);
      this.own.append(check.root);
    }
    this.own.setAttribute('role', 'group');
    this.own.setAttribute('aria-label', t('Allowed weapons'));
    this.note.setAttribute('role', 'status');
    this.heading.tabIndex = -1;
    this.part.append(
      this.heading,
      this.count.root,
      this.presets,
      this.own,
      this.note,
      this.zones.root,
      element('p', 'hint', t('Direct hits on the head count more, on arms and legs less. For bots, too.')),
      // Last, so that what is about bots and weapons stays together.
      ...more,
      box('menu-row', button('button-main', t('Done'), () => this.close())),
    );
    this.part.hidden = true;
    this.root = box('', main, this.part);
  }

  /** `mode` is the chosen game, which may need a certain weapon. */
  show(choice: MatchChoice, rules: WeaponRules, mode: GameModeConfig | undefined): void {
    this.choice = choice;
    if (JSON.stringify(rules) !== JSON.stringify(this.rules)) this.offer(rules);
    const { botCount, weapons, hitZones } = choice;
    this.zones.show(hitZones);
    this.count.select(botCount === null ? USUAL : String(botCount));
    const preset = presetOf(rules, weapons);
    this.presetChooser!.select(preset ? String(rules.presets.indexOf(preset)) : OWN);
    this.own.hidden = preset !== null;
    const chosen = chosenWeapons(rules, weapons);
    for (const [id, check] of this.checks) check.show(chosen.includes(id));
    const extra = allowedWeapons(rules, weapons, mode?.startWeapon ?? null).find((id) => !chosen.includes(id));
    setText(this.note, extra ? t('{mode} always has the {weapon}, too.', { mode: tText(mode!.name), weapon: nameOf(extra) }) : '');
    this.note.hidden = !extra;
    setText(this.opener, describeChoice(choice, rules));
    this.opener.setAttribute('aria-label', t('Bots and weapons: {choice}', { choice: describeChoice(choice, rules) }));
  }

  /** Returns false if it was closed already. Without `focus`, the focus stays where it is. */
  close(focus = true): boolean {
    if (this.part.hidden) return false;
    this.part.hidden = true;
    this.main.hidden = false;
    if (focus) this.opener.focus();
    return true;
  }

  private open(): void {
    this.part.hidden = false;
    this.main.hidden = true;
    this.heading.focus();
  }

  /** The administrator may have changed the presets. */
  private offer(rules: WeaponRules): void {
    this.rules = rules;
    const choices = [
      ...rules.presets.map(({ name, weapons }, i) => ({
        id: String(i),
        name: presetName(name),
        description: weapons.length === WEAPON_IDS.length ? t('All weapons.') : `${weapons.map(nameOf).join(', ')}.`,
      })),
      ...(rules.ownChoice ? [{ id: OWN, name: t('My choice'), description: t('Choose the weapons yourself. At least one.') }] : []),
    ];
    this.presetChooser = new Chooser(`${this.id}-weapons`, t('Weapons for everybody'), choices, 3, (id) =>
      // An own choice begins with the weapons that were there before.
      this.change({ weapons: id === OWN ? chosenWeapons(rules, this.choice.weapons) : rules.presets[Number(id)]!.name }),
    );
    this.presets.replaceChildren(this.presetChooser.root);
  }

  private toggle(weapon: string, on: boolean): void {
    const chosen = chosenWeapons(this.rules!, this.choice.weapons);
    const weapons = WEAPON_IDS.filter((id) => (id === weapon ? on : chosen.includes(id)));
    // The last one stays.
    if (weapons.length === 0) this.checks.get(weapon)!.show(true);
    else this.change({ weapons });
  }

  private change(changes: Partial<MatchChoice>): void {
    this.onChange({ ...this.choice, ...changes });
  }
}
