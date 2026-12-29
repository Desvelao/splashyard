import { APP_ID, APP_NAME, APP_VERSION } from '../app';
import { currentLanguage, isLanguage, LANGUAGES, t, translated, tText } from '../i18n/language';
import { shownPlayer } from '../i18n/names';
import type { Account } from '../account/Account';
import { BOT_LEVEL_CHOICES, type BotLevel } from '../bots/BotConfig';
import { BACKPACKS, COSTUMES, EXTRAS, HATS, LOOK_COLORS, readLook, type CharacterLook } from '../characters/CharacterLook';
import type { GameModeConfig } from '../game-modes/GameMode';
import type { GamePhase } from '../game/GameState';
import type { MatchResults } from '../game/results';
import type { ControlLabels } from '../input/ControlLabels';
import type { MapEntry } from '../maps/maps';
import type { Reward } from '../net/accounts';
import { ONLINE } from '../net/protocol';
import { levelOf } from '../progress/progress';
import { lockedBy } from '../progress/unlocks';
import { followInstall, install } from '../pwa/install';
import { QUALITY_LEVELS, type QualityLevel } from '../settings/quality';
import { CONTROLS, MOUSE_SPEED, type Controls, type Settings } from '../settings/Settings';
import { STYLE_IDS, STYLE_NAMES, type ColorName, type StyleId } from '../style/VisualStyle';
import type { WeaponConfig } from '../weapons/WeaponConfig';
import { rateWeapon } from '../weapons/rating';
import { AccountScreens, rewardView } from './AccountScreens';
import { ControlsScreen, type CaptureNext } from './ControlsScreen';
import { EasierScreen } from './EasierScreen';
import { MatchOptions, type MatchChoice } from './MatchOptions';
import { OnlineScreens, type OnlineActions } from './OnlineScreens';
import { box, button, Check, Chooser, element, focusHeading, meter, pairs, percent, setText, Slider, standingName } from './dom';
import { WEAPON_ICONS } from './icons';
import './ui.css';

const TOUCH_CONTROLS: ReadonlyArray<readonly [action: string, how: string]> = [
  [t('Walk'), t('Left thumb. Push far to run')],
  [t('Look around'), t('Drag on the right side')],
  [t('Use weapon'), t('Splash. Drag it to aim')],
  [t('Switch weapon'), t('Tap a weapon')],
  [t('Others'), t('Jump, Refill, Pause')],
];
const CONTROL_NAMES: Record<Controls, string> = { auto: t('Automatic'), mouse: t('Mouse'), touch: t('Touch') };

const TIPS = [
  t('Bots show a yellow exclamation mark before they spray. Keep moving!'),
  t('If you get soaked, you start again somewhere else. You never lose points. Only in Last One Dry you are out.'),
  t('Hold the button to pull back the slingshot. Let go to shoot.'),
  t('Water balloons splash everyone nearby. Bubbles slow others down, and you.'),
  t('Snowballs slow others down, too. Confetti bursts in the air and reaches everyone around.'),
  t('Bounce on the trampoline in the Backyard to reach the treehouse.'),
];

/** Set while the page is loaded again in another language, to come back to the settings. */
const LANGUAGE_CHANGED = `${APP_ID}-language-changed`;

/** Milliseconds before the results can be left, so that a last click does not skip them. */
const RESULTS_PAUSE = 1000;

export type ScreenId =
  | 'home'
  | 'account'
  | 'play'
  | 'together'
  | 'room'
  | 'character' | 'weapons' | 'settings' | 'controls' | 'easier' | 'help' | 'paused' | 'results';

/** How a match on this computer is played, besides map and game. */
export interface MatchSetupChoice extends MatchChoice {
  botLevel: BotLevel;
  /** Null for the usual length of the game. In a room, the host has a choice of its own. */
  minutes: number | null;
}

export interface MenuActions extends Omit<OnlineActions, 'onSignIn'> {
  /** Starts the chosen game. */
  onStart(): void;
  onPractice(): void;
  onResume(): void;
  onRestart(): void;
  /** Leaves the match for the main menu. */
  onLeave(): void;
  onChoose(mapId: string, modeId: string, setup: MatchSetupChoice): void;
  onScreen(screen: ScreenId): void;
  /** The weapon that is being looked at. */
  onShowWeapon(id: string): void;
  /** The settings wait for a new key or button. */
  onCapture: CaptureNext;
}

export interface MenuContent {
  maps: readonly MapEntry[];
  modes: readonly GameModeConfig[];
  weapons: readonly WeaponConfig[];
  settings: Settings;
  labels: ControlLabels;
  account: Account;
  /** The style in use, which may come from the address of the page. */
  style: StyleId;
  /** What is in use, which may come from there, too. */
  setup: MatchSetupChoice;
  css(color: ColorName): string;
}

const LOCKED_HINT = t('Play matches with an account to unlock more.');

/** All menu screens: main menu, choosing a game, character, weapons, settings, controls, help, pause and results. */
export class Menu {
  private readonly root = element('main', 'menu');
  private readonly notice = element('p', 'menu-notice');
  private readonly screens: Record<ScreenId, HTMLElement>;
  private readonly results = {
    title: element('h1'),
    text: element('p', 'menu-text'),
    body: element('div', 'results'),
    reward: element('div'),
  };
  private readonly start: HTMLButtonElement;
  private readonly practice: HTMLButtonElement;
  private readonly again: HTMLButtonElement;
  private readonly leaveResults: HTMLButtonElement;
  private readonly soundButtons: HTMLButtonElement[] = [];
  private readonly maps: Chooser;
  private readonly modes: Chooser;
  private readonly bots: Chooser;
  private readonly times: Chooser;
  private readonly options: MatchOptions;
  private matchChoice: MatchChoice;
  /** Only possible outside a match, because it rebuilds everything. */
  private readonly styleChooser: Chooser;
  /** Loads the page again, so this is only possible outside a match, too. */
  private readonly languageChooser: Chooser;
  readonly online: OnlineScreens;
  private readonly accounts: AccountScreens;
  private readonly account: Account;
  /** Shows who is playing, and leads to the account. */
  private readonly profileButton: HTMLButtonElement;
  private readonly paused = {
    title: element('h1'),
    text: element('p', 'menu-text'),
    resume: element('span'),
    leave: element('span'),
  };
  private readonly restart: HTMLButtonElement;
  /** Only there if the game is slow. */
  private readonly faster: HTMLButtonElement;
  private fasterLevel: QualityLevel | null = null;
  private readonly keys = box('');
  private readonly gestures = pairs('list controls', TOUCH_CONTROLS);
  private readonly controls: ControlsScreen;
  private readonly easier: EasierScreen;
  private mouseSpeed!: HTMLElement;
  private touchSpeed!: HTMLElement;
  private isOnline = false;
  private screen: ScreenId = 'home';
  /** The button that was pressed last, also with a key or the controller. */
  private pressed: HTMLElement | null = null;
  /** The button that led to a screen. */
  private readonly openers = new Map<ScreenId, HTMLElement | null>();
  private phase: GamePhase = 'menu';
  private loading = false;
  /** Set shortly after a match has ended. */
  private resting = false;

  constructor(
    private readonly content: MenuContent,
    private readonly actions: MenuActions,
  ) {
    const { settings, style } = content;
    this.notice.setAttribute('role', 'status');
    const choose = (): void => {
      this.showOptions();
      const botLevel = this.bots.selected as BotLevel;
      const minutes = ONLINE.minutes.find((one) => String(one) === this.times.selected) ?? null;
      actions.onChoose(this.maps.selected, this.modes.selected, { ...this.matchChoice, botLevel, minutes });
    };
    this.maps = new Chooser('map', t('Map'), translated(content.maps), 4, choose);
    this.modes = new Chooser('mode', t('Game'), translated(content.modes), 4, choose);
    this.bots = new Chooser('bot-level', t('Bots'), translated(BOT_LEVEL_CHOICES), 5, (id) => {
      settings.change({ botLevel: id as BotLevel });
      choose();
    });
    this.bots.select(content.setup.botLevel);
    const styles = STYLE_IDS.map((id) => ({ id, name: tText(STYLE_NAMES[id]) }));
    this.styleChooser = new Chooser('style', t('Look of the game'), styles, 2, (id) =>
      settings.change({ style: id as StyleId }),
    );
    this.styleChooser.select(style);
    // Whoever cannot read the page has to find this, so it does not depend on the language.
    const languages = LANGUAGES.map(({ id, name }) => ({ id, name, lang: id }));
    this.languageChooser = new Chooser('language', 'Language / Idioma', languages, 2, (id) => this.changeLanguage(id));
    this.languageChooser.select(currentLanguage());

    this.start = button('button-main', t('Start'), this.act(actions.onStart));
    const { botCount, weapons, hitZones } = content.setup;
    this.matchChoice = { botCount, weapons, hitZones };
    const times = [
      { id: 'usual', name: t('Usual') },
      ...ONLINE.minutes.map((minutes) => ({ id: String(minutes), name: t('{minutes} minutes', { minutes }) })),
    ];
    this.times = new Chooser('match-time', t('Time'), times, times.length, (id) => {
      settings.change({ matchMinutes: ONLINE.minutes.find((one) => String(one) === id) ?? null });
      choose();
    });
    this.times.select(String(content.setup.minutes ?? 'usual'));
    const main = box('', this.maps.root, this.modes.root, this.bots.root);
    this.options = new MatchOptions('match', main, (choice) => {
      this.matchChoice = choice;
      settings.change({ botCount: choice.botCount, matchWeapons: choice.weapons, hitZones: choice.hitZones });
      choose();
    }, this.times.root);
    main.append(box('menu-row', this.options.opener, this.start));
    this.practice = button('button', t('Practice'), this.act(actions.onPractice));
    this.again = button('button-main', t('Play again'), this.act(actions.onRestart));
    this.leaveResults = button('button', t('Main menu'), this.act(actions.onLeave));
    this.restart = button('button', t('Start again'), this.act(actions.onRestart));
    const { account, css } = content;
    this.account = account;
    const onSignIn = (): void => this.open('account');
    this.faster = button('button button-faster', t('The game is slow. Use simpler graphics'), () => {
      if (this.fasterLevel) settings.change({ quality: this.fasterLevel });
      this.offerQuality(null);
    });
    this.offerQuality(null);
    this.online = new OnlineScreens(settings, account, css, { ...actions, onSignIn }, this.back());
    this.accounts = new AccountScreens({ account, settings, css, onDone: () => this.open('home', true), onPage: () => this.notify('') });
    this.profileButton = button('button profile-button', '', onSignIn);

    this.controls = new ControlsScreen(settings, content.labels, actions.onCapture, () => this.goBack());
    this.easier = new EasierScreen(settings, () => this.goBack());

    this.screens = {
      home: this.createHome(),
      account: this.accounts.root,
      play: this.createPanel(t('Choose a game'), '', this.options.root, this.back()),
      together: this.online.together,
      room: this.online.room,
      character: this.createCharacter(),
      weapons: this.createWeapons(),
      settings: this.createSettings(),
      controls: this.controls.root,
      easier: this.easier.root,
      help: this.createHelp(),
      paused: this.createPaused(),
      results: box(
        'panel panel-side',
        this.results.title,
        this.results.text,
        this.results.body,
        this.results.reward,
        this.again,
        box('menu-row', this.leaveResults),
      ),
    };
    for (const [id, screen] of Object.entries(this.screens)) screen.dataset.screen = id;
    this.root.append(...Object.values(this.screens), this.notice);
    document.body.append(this.root);
    // Not `document.activeElement`: Safari does not focus buttons that are clicked.
    this.root.addEventListener('click', ({ target }) => (this.pressed = (target as Element).closest('button')), true);
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') this.pressBack();
    });
    settings.follow(({ muted }) => {
      for (const sound of this.soundButtons) sound.textContent = muted ? t('Sound: off') : t('Sound: on');
    });
    account.follow(() => {
      this.showOptions();
      const { config, info, profile } = account;
      const who = profile && !account.progression ? shownPlayer(profile.name) : profile && t('{name} · Level {level}', { name: shownPlayer(profile.name), level: levelOf(profile.progress.xp) });
      this.profileButton.textContent = who ?? (info ? t('Who is playing?') : t('Sign in'));
      this.profileButton.hidden = !config;
    });
    content.labels.follow(() => this.showControls());
    this.open('home');
    this.returnToSettings();
  }

  get currentScreen(): HTMLElement {
    return this.screens[this.screen];
  }

  pressBack(): void {
    if (this.root.hidden) return;
    // The room itself is only left with its button.
    if (this.screen === 'room') this.online.closeOptions();
    else if (this.canGoBack) this.goBack();
  }

  pressResume(): void {
    if (this.phase === 'paused') this.act(this.actions.onResume)();
  }

  /** Shows the first screen of a phase. */
  show(phase: GamePhase): void {
    this.phase = phase;
    const wasHidden = this.root.hidden;
    this.root.hidden = phase === 'playing';
    if (phase === 'playing') return;
    this.resting = phase === 'results';
    if (this.resting) {
      setTimeout(() => {
        this.resting = false;
        this.updateButtons();
      }, RESULTS_PAUSE);
    }
    this.open(phase === 'menu' ? 'home' : phase);
    if (wasHidden) focusHeading(this.currentScreen);
    this.updateButtons();
  }

  /** Matches with others go on while a menu is open, and end in the room. */
  setOnline(online: boolean): void {
    this.isOnline = online;
    this.restart.hidden = online;
    this.again.textContent = online ? t('Back to the room') : t('Play again');
    this.leaveResults.textContent = online ? t('Leave the room') : t('Main menu');
    this.paused.leave.textContent = online ? t('Leave the room') : t('Main menu');
    this.showPause(false);
  }

  /** `beginning` is the moment before the player has joined a running match. */
  showPause(beginning: boolean): void {
    const { title, text, resume } = this.paused;
    title.textContent = beginning ? t('Get ready!') : this.isOnline ? t('Menu') : t('Paused');
    text.textContent = beginning
      ? t('The match is about to begin.')
      : this.isOnline
        ? t('The match goes on without you.')
        : t('Take a break. The clock has stopped.');
    resume.textContent = beginning ? t('Join in') : t('Keep playing');
  }

  setChoice(mapId: string, modeId: string): void {
    this.maps.select(mapId);
    this.modes.select(modeId);
    this.showOptions();
  }

  private showOptions(): void {
    const { modes, account } = this.content;
    this.options.show(this.matchChoice, account.weaponRules, modes.find(({ id }) => id === this.modes.selected));
  }

  /** While a map is loading, the game cannot be started. */
  setLoading(loading: boolean): void {
    this.loading = loading;
    this.updateButtons();
  }

  setResults({ title, text, standings, stats }: MatchResults): void {
    this.results.title.textContent = title;
    this.results.text.textContent = text;
    const table = element('ol', 'results-standings');
    for (const { id, name, color, points, isYours } of standings) {
      const row = element('li', isYours ? 'standing standing-yours' : 'standing');
      const dot = element('span', 'standing-color');
      dot.style.background = this.content.css(color);
      row.append(dot, standingName({ id, name }), element('span', 'standing-points', String(points)));
      table.append(row);
    }
    this.results.body.replaceChildren(...(standings.length > 0 ? [table] : []), pairs('list results-list', stats));
    this.setReward(null);
  }

  /** Explains the controls that are in use. */
  private showControls(): void {
    const { labels } = this.content;
    const touch = labels.device === 'touch';
    this.keys.replaceChildren(pairs('list controls', labels.list()));
    this.keys.hidden = this.mouseSpeed.hidden = touch;
    this.gestures.hidden = this.touchSpeed.hidden = !touch;
  }

  /** Suggests lower graphics in the pause menu, or nothing. */
  offerQuality(level: QualityLevel | null): void {
    this.fasterLevel = level;
    this.faster.hidden = level === null;
  }

  /** What the match was worth. Comes a moment after the results. */
  setReward(reward: Reward | null): void {
    this.results.reward.replaceChildren(...(reward ? [rewardView(reward, this.account.itemsLocked)] : []));
  }

  notify(message: string): void {
    this.notice.textContent = message;
  }

  /** `isBack` returns to a screen, to the button that led away from it. */
  open(screen: ScreenId, isBack = false): void {
    const left = this.screen;
    if (left === 'account' && screen !== 'account') this.accounts.leave();
    if (screen === 'controls') this.controls.enter();
    this.online.forgetPin();
    this.screen = screen;
    for (const [id, node] of Object.entries(this.screens)) node.hidden = id !== screen;
    // The character and the weapons need a clear view.
    this.root.classList.toggle('menu-clear', ['home', 'character', 'weapons', 'results'].includes(screen));
    this.languageChooser.root.hidden = this.styleChooser.root.hidden = this.phase !== 'menu';
    this.notice.textContent = '';
    if (screen !== left && !isBack) this.openers.set(screen, this.pressed);
    // Only now, because nothing hidden can have the focus.
    if (screen === 'account') this.accounts.enter();
    else if (screen !== left) this.moveFocus(isBack ? this.openers.get(left) : null);
    this.actions.onScreen(screen);
  }

  /** The button that had the focus is hidden now. Room updates open the same screen again, and must not come here. */
  private moveFocus(opener: HTMLElement | null | undefined): void {
    if (opener && this.currentScreen.contains(opener)) opener.focus();
    if (!opener || document.activeElement !== opener) focusHeading(this.currentScreen);
  }

  private get canGoBack(): boolean {
    return !['home', 'paused', 'results', 'room'].includes(this.screen) && !this.accounts.isBusy;
  }

  private goBack(): void {
    if (this.screen === 'play' && this.options.close()) return;
    if (this.screen === 'controls' || this.screen === 'easier') this.open('settings', true);
    else this.open(this.phase === 'paused' ? 'paused' : 'home', true);
  }

  private back(): HTMLElement {
    return box('menu-row', button('button', t('Back'), () => this.goBack()));
  }

  private act(action: () => void): () => void {
    return () => {
      this.notice.textContent = '';
      action();
    };
  }

  private link(text: string, screen: ScreenId): HTMLButtonElement {
    return button('button', text, () => this.open(screen));
  }

  private createSound(): HTMLButtonElement {
    const { settings } = this.content;
    const sound = button('button', '', () => settings.change({ muted: !settings.data.muted }));
    this.soundButtons.push(sound);
    return sound;
  }

  private createPanel(title: string, className: string, ...children: Node[]): HTMLElement {
    return box(`panel ${className}`, element('h1', '', title), ...children);
  }

  private createHome(): HTMLElement {
    const logo = element('h1', 'logo');
    logo.setAttribute('aria-label', APP_NAME);
    const words = APP_NAME.split(' ');
    // A long word would be wider than the buttons below, so its letters get smaller.
    logo.style.setProperty('--logo-fit', String(Math.min(1, 7 / Math.max(...words.map(({ length }) => length)))));
    for (const word of words) {
      const line = element('span', 'logo-word');
      line.setAttribute('aria-hidden', 'true');
      for (const letter of word) line.append(element('span', 'logo-letter', letter));
      logo.append(line);
    }
    return box(
      'home',
      logo,
      this.profileButton,
      box(
        'home-buttons',
        button('button-main', t('Play'), () => this.open('play')),
        button('button button-wide', t('Play together'), () => this.open('together')),
        this.practice,
        this.link(t('Character'), 'character'),
        this.link(t('Weapons'), 'weapons'),
        this.link(t('Settings'), 'settings'),
        this.link(t('Help'), 'help'),
        this.createSound(),
      ),
    );
  }

  private createCharacter(): HTMLElement {
    const { settings, css, account } = this.content;
    const change = (part: Partial<Record<keyof CharacterLook, string>>): void =>
      settings.change({ look: readLook({ ...settings.data.look, ...part }) });
    const colors = translated(LOOK_COLORS).map(({ id, name }) => ({ id, name, color: css(id) }));
    const hint = element('p', 'hint locked-hint', LOCKED_HINT);
    hint.setAttribute('role', 'status');
    const explain = (text: string): void => setText(hint, text);
    const choosers = {
      costume: new Chooser('costume', t('Costume'), translated(COSTUMES), 4, (costume) => change({ costume })),
      color: new Chooser('color', t('Colour'), colors, 8, (color) => change({ color })),
      hat: new Chooser('hat', t('Hat'), translated(HATS), 4, (hat) => change({ hat }), explain),
      backpack: new Chooser('backpack', t('Back|worn'), translated(BACKPACKS), 5, (backpack) => change({ backpack }), explain),
      extra: new Chooser('extra', t('Extra'), translated(EXTRAS), 4, (extra) => change({ extra }), explain),
    };
    settings.follow(({ look }) => {
      for (const part of Object.keys(choosers) as Array<keyof CharacterLook>) choosers[part].select(look[part]);
    });
    account.follow(() => {
      const { progress } = account;
      for (const part of ['hat', 'backpack', 'extra'] as const) choosers[part].lock((id) => lockedBy(part, id, progress, account.itemsLocked));
      explain(LOCKED_HINT);
      hint.hidden = !account.itemsLocked;
    });
    const surprise = button('button', t('Surprise me'), () => {
      const any = (part: keyof CharacterLook, options: ReadonlyArray<{ id: string }>): string => {
        const free = options.filter(({ id }) => !lockedBy(part, id, account.progress, account.itemsLocked));
        return free[Math.floor(Math.random() * free.length)]!.id;
      };
      change({
        costume: any('costume', COSTUMES),
        color: any('color', LOOK_COLORS),
        hat: any('hat', HATS),
        backpack: any('backpack', BACKPACKS),
        extra: any('extra', EXTRAS),
      });
    });
    const parts = Object.values(choosers).map(({ root }) => root);
    return this.createPanel(
      t('Your character'),
      'panel-side panel-character',
      ...parts,
      hint,
      box('menu-row', surprise, button('button-main', t('Done'), () => this.goBack())),
    );
  }

  private createWeapons(): HTMLElement {
    const { weapons, settings } = this.content;
    const bars = element('div', 'ratings');
    const showRatings = (id: string): void => {
      const config = weapons.find((weapon) => weapon.id === id) ?? weapons[0]!;
      bars.replaceChildren(
        ...rateWeapon(config, weapons).map(([name, value]) =>
          box('rating', element('span', 'rating-name', name), meter('rating-bar', name, value)),
        ),
      );
      this.actions.onShowWeapon(id);
    };
    const choices = translated(weapons).map(({ id, name, description }) => ({ id, name, description, icon: WEAPON_ICONS[id] }));
    const chooser = new Chooser('weapon', t('Start with'), choices, 2, (id) => settings.change({ startWeapon: id }));
    settings.follow(({ startWeapon }) => {
      chooser.select(startWeapon);
      showRatings(startWeapon);
    });
    return this.createPanel(
      t('Weapons'),
      'panel-side',
      chooser.root,
      bars,
      element('p', 'hint', t('If a match does not have this weapon, you begin with another one. Territory Control starts with the Paint Blaster.')),
      box('menu-row', button('button-main', t('Done'), () => this.goBack())),
    );
  }

  private changeLanguage(id: string): void {
    if (!isLanguage(id)) return;
    this.content.settings.change({ language: id });
    try {
      sessionStorage.setItem(LANGUAGE_CHANGED, 'true');
    } catch {
      // Then the game begins with the main menu.
    }
    window.location.reload();
  }

  private returnToSettings(): void {
    try {
      if (sessionStorage.getItem(LANGUAGE_CHANGED) === null) return;
      sessionStorage.removeItem(LANGUAGE_CHANGED);
    } catch {
      return;
    }
    this.open('settings');
    this.languageChooser.root.querySelector<HTMLInputElement>('input:checked')?.focus();
  }

  private createSettings(): HTMLElement {
    const { settings } = this.content;
    const volume = { min: 0, max: 1, step: 0.05, format: percent };
    const effects = new Slider(t('Sound effects'), {
      ...volume,
      onChange: (effectsVolume) => settings.change({ effectsVolume }),
    });
    const ambience = new Slider(t('Nature sounds'), {
      ...volume,
      onChange: (ambienceVolume) => settings.change({ ambienceVolume }),
    });
    const mouse = new Slider(t('Mouse speed'), {
      ...MOUSE_SPEED,
      step: 0.05,
      format: percent,
      onChange: (mouseSpeed) => settings.change({ mouseSpeed }),
    });
    const finger = new Slider(t('Touch speed'), {
      ...MOUSE_SPEED,
      step: 0.05,
      format: percent,
      onChange: (touchSpeed) => settings.change({ touchSpeed }),
    });
    this.mouseSpeed = mouse.root;
    this.touchSpeed = finger.root;
    const controls = new Chooser(
      'controls',
      t('Controls'),
      CONTROLS.map((id) => ({ id, name: CONTROL_NAMES[id] })),
      3,
      (id) => settings.change({ controls: CONTROLS.find((one) => one === id) }),
    );
    const qualities = QUALITY_LEVELS.map((id) => ({ id, name: tText(id[0]!.toUpperCase() + id.slice(1)) }));
    const quality = new Chooser('quality', t('Graphics (choose Low if the game is slow)'), qualities, 3, (id) =>
      settings.change({ quality: QUALITY_LEVELS.find((level) => level === id) }),
    );
    const motion = new Check(t('Camera moves while walking'), (viewMotion) => settings.change({ viewMotion }));
    const levels = new Check(t('Show what is left in weapons'), (weaponLevels) => settings.change({ weaponLevels }));

    settings.follow((data) => {
      effects.show(data.effectsVolume);
      ambience.show(data.ambienceVolume);
      mouse.show(data.mouseSpeed);
      finger.show(data.touchSpeed);
      controls.select(data.controls);
      quality.select(data.quality);
      motion.show(data.viewMotion);
      levels.show(data.weaponLevels);
    });
    return this.createPanel(
      t('Settings'),
      '',
      this.languageChooser.root,
      effects.root,
      ambience.root,
      mouse.root,
      finger.root,
      motion.root,
      levels.root,
      controls.root,
      quality.root,
      this.styleChooser.root,
      box('menu-row', this.link(t('Keys and buttons'), 'controls'), this.link(t('Easier to play'), 'easier')),
      this.createInstall(),
      box(
        'menu-row',
        this.createSound(),
        button('button-main', t('Done'), () => this.goBack()),
        element('span', 'version', t('Version {version}', { version: APP_VERSION })),
      ),
    );
  }

  /** Only there if the browser can install the game and has not done it yet. */
  private createInstall(): HTMLElement {
    const ask = button('button', t('Install the game'), install);
    const byHand = element('p', 'menu-text', t('To install the game, tap Share in Safari, then Add to Home Screen.'));
    const row = box('menu-row', ask, byHand);
    followInstall((way) => {
      row.hidden = way === 'none';
      ask.hidden = way !== 'prompt';
      byHand.hidden = way !== 'by-hand';
    });
    return row;
  }

  private createHelp(): HTMLElement {
    const tips = element('ul', 'tips');
    for (const tip of TIPS) tips.append(element('li', '', tip));
    const games = pairs(
      'list games',
      translated(this.content.modes).map(({ name, description }) => [name, description] as const),
    );
    return this.createPanel(
      t('Help'),
      'panel-wide',
      box('columns', box('', this.keys, this.gestures), box('column', games, tips)),
      this.back(),
    );
  }

  private createPaused(): HTMLElement {
    const { onResume, onLeave } = this.actions;
    const { title, text, resume, leave } = this.paused;
    const keepPlaying = button('button-main', '', this.act(onResume));
    keepPlaying.append(resume);
    const leaveMatch = button('button', '', this.act(onLeave));
    leaveMatch.append(leave);
    this.setOnline(false);
    return box(
      'panel',
      title,
      text,
      keepPlaying,
      this.faster,
      box('menu-row', this.restart, leaveMatch),
      box('menu-row', this.link(t('Settings'), 'settings'), this.link(t('Help'), 'help'), this.createSound()),
    );
  }

  private updateButtons(): void {
    this.start.disabled = this.practice.disabled = this.loading;
    this.start.textContent = this.loading ? t('Loading...') : t('Start');
    this.again.disabled = this.leaveResults.disabled = this.resting;
  }
}
