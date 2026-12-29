import { t, tText } from '../i18n/language';
import type * as pc from 'playcanvas';
import { Account, TIME_IS_UP } from '../account/Account';
import { ApiError } from '../account/callApi';
import { AudioManager } from '../audio/AudioManager';
import { BOT_CONFIGS } from '../bots/BotConfig';
import { goalOf, type GameModeConfig } from '../game-modes/GameMode';
import { GAME_MODES, PRACTICE } from '../game-modes/modes';
import { ControlLabels, type Device } from '../input/ControlLabels';
import { InputManager } from '../input/InputManager';
import { TriggerLatch } from '../input/TriggerLatch';
import { MAPS, type MapEntry } from '../maps/maps';
import { followCalm } from '../settings/calmMotion';
import { QUALITY } from '../settings/quality';
import { QualityWatch } from '../settings/QualityWatch';
import type { Settings, SettingsData, TextSize } from '../settings/Settings';
import { createStyle } from '../style/createStyle';
import type { ColorName, StyleId, VisualStyle } from '../style/VisualStyle';
import { HUD } from '../ui/HUD';
import { Menu, type MatchSetupChoice, type ScreenId } from '../ui/Menu';
import { MenuNavigator } from '../ui/MenuNavigator';
import { allowedWeapons } from '../weapons/weaponRules';
import { PLAYER_WEAPONS } from '../weapons/weapons';
import { GameLoop } from './GameLoop';
import type { GameOptions } from './GameOptions';
import { GameState } from './GameState';
import { GameWorld } from './GameWorld';
import type { WorldView } from './WorldView';
import { describeResults, hasWon } from './results';
import { Session, type SessionServices, type SessionView } from './Session';
import { JoinError } from '../net/NetClient';
import { NetWorld } from '../net/NetWorld';
import { OnlinePlay } from '../net/OnlinePlay';
import { ONLINE_MODES, type MatchInfo, type MatchSnapshot } from '../net/protocol';

function byId<T extends { id: string }>(entries: readonly T[], id: string | null): T {
  return entries.find((entry) => entry.id === id) ?? entries[0]!;
}

const MENU_VIEWS: Partial<Record<ScreenId, SessionView>> = { character: 'character', weapons: 'weapon' };

/** Multiplies the size of everything in menus. During a match there is less room, see ui.css. */
const TEXT_SCALE: Record<TextSize, number> = { normal: 1, large: 1.2, largest: 1.4 };

/** Connects a session to input, sound and the user interface, and switches between sessions. */
export class Game {
  readonly state = new GameState();
  private readonly audio = new AudioManager();
  private readonly hud: HUD;
  private readonly menu: Menu;
  private readonly navigator: MenuNavigator;
  private readonly input: InputManager;
  private readonly labels: ControlLabels;
  /** Mouse or finger, whatever touched the page last. */
  private pointer: Device = 'mouse';
  private readonly loop = new GameLoop((dt) => {
    if (this.state.phase === 'playing') this.stepMatch(dt);
    else this.session?.rest(dt);
  });
  private readonly latch = new TriggerLatch();
  /** Things move less, by choice of the player or the system. */
  private calm = false;
  private readonly online: OnlinePlay;
  private readonly account: Account;
  private readonly qualityWatch = new QualityWatch();
  private quality: SettingsData['quality'] | null = null;
  /** News for a match whose map is still being loaded. */
  private waitingNews: MatchSnapshot[] | null = null;
  private style: VisualStyle;
  /** One of each look, because a style keeps all meshes and materials that it has made. */
  private readonly styles = new Map<StyleId, VisualStyle>();
  private map: MapEntry;
  /** The game of the current session, which may be Practice. */
  private mode: GameModeConfig;
  /** The game that "Start" plays. */
  private chosen: GameModeConfig;
  private setup: MatchSetupChoice;
  /** The weapons that the current match on this computer allows. */
  private builtWeapons = '';
  private session: Session | null = null;
  private isEntering = false;
  /** Counts requests, so that only the latest choice is shown. */
  private loadCount = 0;
  /** Position of the current frame between the last two steps. Kept while paused. */
  private alpha = 1;
  /** Begin a new match as soon as the mouse is captured. */
  private restartOnLock = true;
  private screen: ScreenId = 'home';
  /** The settings that the current session was built with. */
  private built: SettingsData;

  constructor(
    private readonly app: pc.AppBase,
    style: StyleId,
    private readonly options: GameOptions,
    private readonly settings: Settings,
  ) {
    this.style = this.styleOf(style);
    this.built = settings.data;
    this.map = byId(MAPS, options.mapId ?? settings.data.mapId);
    this.chosen = this.mode = byId(GAME_MODES, options.modeId ?? settings.data.modeId);
    const { botLevel, botCount, matchWeapons, hitZones, matchMinutes } = settings.data;
    this.setup = {
      botLevel: options.botLevel ?? botLevel,
      botCount: options.bots ?? botCount,
      weapons: options.weapons ?? matchWeapons,
      hitZones: options.hitZones ?? hitZones,
      minutes: matchMinutes,
    };
    const css = (color: ColorName): string => this.style.css(color);
    this.labels = new ControlLabels(settings);
    this.hud = new HUD(PLAYER_WEAPONS, this.labels, css, (slot) => this.input.selectWeapon(slot));
    this.input = new InputManager(
      app.graphicsDevice.canvas as HTMLCanvasElement,
      (active) => this.onActiveChange(active),
      () => settings.change({ muted: !settings.data.muted }),
    );
    this.account = new Account(
      settings,
      (message) => {
        this.hud.showMessage(message);
        // The HUD is not there with the results.
        if (this.state.phase === 'results') this.menu.notify(message);
      },
      (message) => this.stopMatch(message),
    );
    this.menu = new Menu(
      { account: this.account, maps: MAPS, modes: GAME_MODES, weapons: PLAYER_WEAPONS, settings, labels: this.labels, style, setup: this.setup, css },
      {
        onStart: () => void this.startChosen(),
        onPractice: () => void this.practice(),
        onResume: () => this.play(false),
        onRestart: () => {
          if (this.online.isConnected) this.showRoom();
          else this.play(true);
        },
        onLeave: () => {
          if (this.online.isConnected) this.online.leave();
          else this.leave();
        },
        onChoose: (mapId, modeId, setup) => {
          this.setup = setup;
          this.chosen = byId(GAME_MODES, modeId);
          settings.change({ mapId, modeId });
          void this.choose(byId(MAPS, mapId), this.chosen);
        },
        onScreen: (screen) => this.onScreen(screen),
        onCreateRoom: (name, pin) =>
          void this.enterRoom(pin, (ticket) => this.online.create(ticket, name, settings.data.look)),
        onJoinRoom: (code, name, pin) =>
          void this.enterRoom(pin, (ticket) => this.online.join(code, ticket, name, settings.data.look)),
        onLeaveRoom: () => this.online.leave(),
        onRoomMessage: (type, message) => this.online.send(type, message),
        onShowWeapon: (id) => this.session?.stage.setWeapon(byId(PLAYER_WEAPONS, id).model),
        onCapture: (wantsPad, spot) => this.input.captureNext(wantsPad, spot),
      },
    );
    this.navigator = new MenuNavigator(this.menu);
    this.online = new OnlinePlay(
      {
        onRoom: (info) => {
          this.menu.online.showRoom(info);
          if (info.playing) return;
          const { phase } = this.state;
          if (phase === 'menu') this.menu.open('room');
          // The match ended while the connection was lost, so its end was never heard of.
          else if ((phase === 'playing' || phase === 'paused') && this.netWorld && this.netWorld.match.phase !== 'over') {
            this.showRoom();
            this.input.release();
          }
        },
        onMatch: (info) => void this.startOnlineMatch({ ...info, roster: this.menu.online.masked(info.roster) }),
        onRoster: (roster) => this.netWorld?.setRoster(this.menu.online.masked(roster)),
        onReward: (reward) => {
          this.account.addReward(reward);
          this.menu.setReward(reward);
        },
        onSnapshot: (snapshot) => {
          if (this.waitingNews) this.waitingNews.push(snapshot);
          else this.netWorld?.receive(snapshot);
        },
        onConnection: (working) => {
          this.hud.setConnected(working);
          this.menu.notify(working ? '' : t('Connection lost. Trying again...'));
        },
        onClosed: (message) => void this.leaveOnline(message),
      },
      options.lag,
    );
    this.setPointer(window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse');
    // Some devices have both. Whatever was used for the menu is also used for playing.
    document.addEventListener('pointerdown', ({ pointerType }) => this.setPointer(pointerType === 'mouse' ? 'mouse' : 'touch'), {
      capture: true,
    });
    // Otherwise a match started with the keyboard would not capture the mouse.
    document.addEventListener('keydown', () => {
      if (this.labels.device === 'pad') this.setPointer(this.pointer);
    });
    window.matchMedia('(orientation: portrait)').addEventListener('change', ({ matches }) => {
      if (matches && this.input.isTouch && this.input.isActive) this.input.release();
    });
    document.addEventListener('click', (event) => {
      this.unlockAudio();
      if (event.target instanceof Element && event.target.closest('button, input')) this.audio.play('click');
    });
    this.state.onChange((phase) => {
      this.menu.offerQuality(this.qualityWatch.suggestion(settings.data.quality));
      this.menu.show(phase);
      this.hud.setVisible(phase === 'playing');
      document.documentElement.classList.toggle('in-match', phase === 'playing');
      this.latch.clear();
      if (phase !== 'playing') this.world.weapons.releaseTrigger();
    });
    settings.follow((data) => this.applySettings(data));
    followCalm(settings, (calm) => {
      this.calm = calm;
      document.documentElement.classList.toggle('calm', calm);
    });
    app.on('update', (frameTime: number) => this.update(frameTime));
  }

  /** The rules of the current session. */
  get world(): WorldView {
    return this.current.world;
  }

  /** The complete rules, which only exist on this computer when playing alone. For browser tests. */
  get localWorld(): GameWorld {
    if (!(this.world instanceof GameWorld)) throw new Error('This match runs on the game server');
    return this.world;
  }

  get current(): Session {
    if (!this.session) throw new Error('No map has been loaded yet');
    return this.session;
  }

  /** Loads the first map, and goes back to a room if the page was loaded again. */
  async start(): Promise<void> {
    // At once, because the server keeps a place only for a while. Given up if the
    // player starts something else in the meantime.
    void this.online.resume(() => this.state.phase === 'menu');
    // The game does not wait for the account: it also works without the server.
    void this.account.load().then(() => this.onScreen(this.screen));
    await this.choose(this.map, this.chosen);
    // The account may have brought another colour in the meantime.
    this.onScreen(this.screen);
  }

  /** The match on the game server, if there is one. */
  get netWorld(): NetWorld | null {
    return this.session?.world instanceof NetWorld ? this.session.world : null;
  }

  /** Opens a match on this computer. Returns false if another choice was made in the meantime. */
  private async choose(map: MapEntry, mode: GameModeConfig): Promise<boolean> {
    this.map = map;
    this.mode = mode;
    // Practice has a button of its own, and leaves the choice as it is.
    this.menu.setChoice(map.id, this.chosen.id);
    const { data } = this.settings;
    const weapons = this.weaponsFor(mode);
    this.builtWeapons = weapons.join();
    return this.openSession(map, mode, (config, modeConfig, physics, feedback) =>
      new GameWorld(config, modeConfig, physics, feedback, {
        matchSeconds: this.options.matchSeconds ?? (this.setup.minutes === null ? null : this.setup.minutes * 60),
        bots: this.setup.botCount,
        weapons,
        hitZones: this.setup.hitZones,
        startWeapon: data.startWeapon,
        playerColor: data.look.color,
        botConfig: BOT_CONFIGS[this.setup.botLevel],
      }),
    );
  }

  private weaponsFor(mode: GameModeConfig): readonly string[] {
    return allowedWeapons(this.account.weaponRules, this.setup.weapons, mode.startWeapon);
  }

  private async openSession(
    map: MapEntry,
    mode: GameModeConfig,
    createWorld: SessionServices['createWorld'],
  ): Promise<boolean> {
    const request = ++this.loadCount;
    this.menu.setLoading(true);
    try {
      const { app, style, audio, hud } = this;
      const { data } = this.settings;
      const isWanted = (): boolean => request === this.loadCount;
      const mapConfig = await map.load();
      if (!isWanted()) return false;
      const session = await Session.create(mapConfig, mode, {
        app,
        style,
        audio,
        hud,
        createWorld,
        sleeve: data.look.color,
        onMatchEnd: () => this.endMatch(mode),
      }, isWanted);
      if (!session) return false;
      this.session?.dispose();
      this.session = session;
      this.built = data;
      session.setQuality(QUALITY[data.quality]);
      session.showWeaponLevels(data.weaponLevels);
      this.showOnStage(data);
      this.audio.setAmbience(mapConfig.ambience);
      this.hud.setMode(mode, session.world.territory?.zones ?? []);
      this.menu.setLoading(false);
      return true;
    } catch (error) {
      if (request === this.loadCount) this.menu.notify(t('This map could not be loaded. Please try again.'));
      throw error;
    }
  }

  private async enterRoom(pin: string | null, connect: (ticket: string | null) => Promise<void>): Promise<void> {
    // A second press would open a second connection.
    if (this.isEntering) return;
    this.isEntering = true;
    this.menu.online.setBusy(true);
    this.menu.notify(t('Connecting...'));
    try {
      await connect(await this.account.ticket(pin));
      this.menu.notify('');
    } catch (error) {
      const isKnown = error instanceof JoinError || error instanceof ApiError;
      this.menu.notify(isKnown ? error.message : t('Something went wrong. Please try again.'));
    } finally {
      this.isEntering = false;
      this.menu.online.setBusy(false);
    }
  }

  private async startOnlineMatch(info: MatchInfo): Promise<void> {
    if (this.netWorld?.matchNumber === info.match) {
      this.netWorld.resume(info);
      return;
    }
    this.account.dropSolo();
    const news: MatchSnapshot[] = [];
    this.waitingNews = news;
    const map = byId(MAPS, info.map);
    const mode = byId(ONLINE_MODES, info.mode);
    const opened = await this.openSession(
      map,
      mode,
      (config, modeConfig, physics, feedback) =>
        new NetWorld(config, modeConfig, physics, feedback, info, (packet) => this.online.send('input', packet)),
    );
    if (!opened) return;
    this.waitingNews = null;
    this.menu.setOnline(true);
    for (const snapshot of news) this.netWorld?.receive(snapshot);
    // It may have ended while the map was loading. The results are shown then.
    if (this.netWorld?.match.phase === 'over') return;
    this.state.set('paused');
    this.menu.showPause(true);
    // Works for whoever has just clicked; the others are asked to click.
    this.restartOnLock = false;
    this.input.begin().catch(() => {});
    this.showGoal(mode);
  }

  /** After a match with others. */
  private showRoom(): void {
    this.state.set('menu');
    this.menu.open('room');
  }

  private async leaveOnline(message: string): Promise<void> {
    this.waitingNews = null;
    this.hud.setConnected(true);
    this.menu.setOnline(false);
    if (this.state.phase === 'playing') this.input.release();
    // Back to a match on this computer, which also shows the map behind the menu.
    await this.choose(this.map, this.chosen);
    this.state.set('menu');
    this.menu.open('home');
    this.menu.notify(message);
  }

  private play(restart: boolean): void {
    if (restart && !this.mayPlayAlone()) return;
    this.restartOnLock = restart;
    this.unlockAudio();
    this.input.begin().catch(() => this.menu.notify(t('Not ready yet. Wait a second and click again.')));
  }

  /** `used` is what was used last. The player can also decide for one of the two. */
  private setPointer(used: Device): void {
    this.pointer = used;
    const { controls } = this.settings.data;
    this.setDevice(controls === 'auto' ? used : controls);
  }

  private setDevice(device: Device): void {
    if (this.input.isActive) return;
    this.input.setDevice(device);
    this.labels.setDevice(device);
    const { classList } = document.documentElement;
    classList.toggle('touch-layout', device === 'touch');
    classList.toggle('controller-layout', device === 'pad');
  }

  /** Not every browser accepts a controller as permission for sound. Asking too early would only cause a warning. */
  private unlockAudio(): void {
    if (navigator.userActivation?.hasBeenActive ?? true) this.audio.unlock();
  }

  /** Controller and menus. */
  private pollController(frameTime: number): void {
    // The error screen looks at the controller itself, and nothing behind it may be operated.
    if (document.getElementById('problem')) return;
    const { input, labels } = this;
    const wasBusy = input.isActive || input.isCapturing;
    input.poll();
    const { pad } = input;
    labels.setPad(pad.id);
    if (pad.fresh.size > 0) this.unlockAudio();
    // The button that has just paused the match must not do anything in the menu.
    if (wasBusy) return;
    if (pad.fresh.size > 0 || pad.direction.x !== 0 || pad.direction.y !== 0) this.setDevice('pad');
    if (labels.device === 'pad' && pad.id !== null) this.navigator.update(pad, frameTime);
  }

  /** Tells the player what is missing. */
  private mayPlayAlone(): boolean {
    const problem = this.account.soloProblem;
    if (problem === null) return true;
    if (problem === 'time') {
      this.menu.notify(TIME_IS_UP);
      return false;
    }
    // Out of the results or the pause, if necessary.
    if (this.state.phase !== 'menu') this.leave();
    this.menu.open('account');
    if (problem === 'sign-in') this.menu.notify(t('Please sign in to play.'));
    return false;
  }

  /** The server does not allow the match that has just begun. */
  private stopMatch(message: string): void {
    if (this.netWorld || this.state.phase === 'menu') return;
    this.leave();
    this.input.release();
    this.menu.notify(message);
  }

  private startChosen(): Promise<void> {
    return this.playAlone(this.chosen);
  }

  private practice(): Promise<void> {
    return this.playAlone(PRACTICE);
  }

  private async playAlone(mode: GameModeConfig): Promise<void> {
    if (!this.mayPlayAlone()) return;
    // Some browsers only give the mouse away right after a click. If loading took too
    // long, the second click finds everything ready.
    const isReady = this.session && !this.netWorld && this.mode === mode && this.session.map.id === this.map.id;
    if (isReady || (await this.choose(this.map, mode))) this.play(true);
  }

  private onActiveChange(active: boolean): void {
    if (!active) {
      if (this.state.phase !== 'playing') return;
      this.state.set('paused');
      this.menu.showPause(false);
      this.account.pauseSolo();
      return;
    }
    this.state.set('playing');
    if (!this.restartOnLock) {
      this.account.resumeSolo();
      return;
    }
    this.restartOnLock = false;
    this.current.restart();
    this.account.startSolo();
    this.showGoal(this.mode);
    if (this.world.match.phase === 'intro') this.hud.showCount(String(this.world.match.introSecondsLeft));
  }

  private showGoal(mode: GameModeConfig): void {
    this.hud.showMessage(tText(goalOf(mode, this.world.you.team?.id ?? null)));
  }

  private endMatch(mode: GameModeConfig): void {
    const { you } = this.world;
    const standings = this.world.mode.standings();
    this.menu.setResults(describeResults(you, standings, mode));
    this.state.set('results');
    this.input.release();
    // Matches on the game server are counted there.
    if (this.netWorld) return;
    const { soaks, targets, points } = you;
    const own = standings.find(({ isYours }) => isYours);
    const stats = { soaks, targets, tiles: mode.territory ? points : 0, won: own ? hasWon(standings, own.id) : false };
    void this.account.finishSolo(stats).then((reward) => {
      if (reward && this.state.phase === 'results') this.menu.setReward(reward);
    });
  }

  private leave(): void {
    this.account.dropSolo();
    this.current.restart();
    this.state.set('menu');
  }

  private onScreen(screen: ScreenId): void {
    const isNew = screen !== this.screen;
    // If the server did not answer before, the screens about accounts ask again at once.
    if (isNew && (screen === 'account' || screen === 'together')) void this.account.refresh();
    this.screen = screen;
    // A new colour or weapon needs a new session. So do other rules of the server, which come a moment after the start.
    const { built } = this;
    const { data } = this.settings;
    const changed =
      data.look.color !== built.look.color || data.startWeapon !== built.startWeapon ||
      this.weaponsFor(this.mode).join() !== this.builtWeapons;
    // After Practice, the menu goes back to the chosen game.
    const isOver = isNew && this.mode !== this.chosen && (screen === 'home' || screen === 'play');
    // Never during a match: its score and clock would be lost.
    if (this.state.phase !== 'menu' || !this.session || this.netWorld) return;
    if (isOver || (screen === 'home' && changed)) void this.choose(this.map, isOver ? this.chosen : this.mode);
  }

  private applySettings(data: Readonly<SettingsData>): void {
    this.audio.setVolumes(data);
    const { classList, style } = document.documentElement;
    style.setProperty('--text-size', String(TEXT_SCALE[data.textSize]));
    classList.toggle('bigger-text', data.textSize !== 'normal');
    classList.toggle('long-messages', data.longMessages);
    this.hud.setMuted(data.muted);
    this.input.setBindings(data.keys, data.pad);
    if (data.controls !== 'auto' && this.labels.device !== 'pad') this.setDevice(data.controls);
    if (data.quality !== this.quality) this.qualityWatch.reset();
    this.quality = data.quality;
    const quality = QUALITY[data.quality];
    const { graphicsDevice } = this.app;
    const pixelRatio = Math.min(window.devicePixelRatio, quality.pixelRatio);
    if (graphicsDevice.maxPixelRatio !== pixelRatio) {
      graphicsDevice.maxPixelRatio = pixelRatio;
      this.app.resizeCanvas();
    }
    this.session?.setQuality(quality);
    this.session?.showWeaponLevels(data.weaponLevels);
    this.showOnStage(data);
    if (data.style && data.style !== this.built.style && this.session && !this.netWorld && data.style !== this.style.id) {
      this.style = this.styleOf(data.style);
      void this.choose(this.map, this.mode);
    }
  }

  private styleOf(id: StyleId): VisualStyle {
    let style = this.styles.get(id);
    if (!style) this.styles.set(id, (style = createStyle(id, this.app.graphicsDevice)));
    return style;
  }

  private showOnStage({ look, startWeapon }: Readonly<SettingsData>): void {
    this.session?.stage.setLook(look);
    this.session?.stage.setWeapon(byId(PLAYER_WEAPONS, startWeapon).model);
  }

  private stepMatch(dt: number): void {
    if (!this.session) return;
    const { pressOnce, alwaysRun, weaponLevels } = this.settings.data;
    const { weapons, match } = this.world;
    const move = this.input.takeMove();
    let weapon = this.input.takeWeapon();
    if (pressOnce) weapon = this.latch.apply(weapon, weapons.activeIndex, weapons.active.config.firing.type);
    // A press during the countdown must not start anything later.
    if (!pressOnce || match.phase !== 'running') this.latch.clear();
    this.session.step({ ...move, run: move.run || alwaysRun }, { ...weapon, showsTanks: weaponLevels }, dt);
  }

  private get view(): SessionView {
    switch (this.state.phase) {
      case 'menu':
        return MENU_VIEWS[this.screen] ?? 'map';
      case 'results':
        return 'results';
      default:
        return 'match';
    }
  }

  private update(frameTime: number): void {
    this.pollController(frameTime);
    if (!this.session) return;
    const { data } = this.settings;
    if (this.state.phase === 'playing') {
      const speeds = { mouse: data.mouseSpeed, touch: data.touchSpeed, pad: data.padSpeed };
      const look = this.input.takeLook(frameTime, speeds, {
        pointer: () => (data.pointerAimHelp ? this.current.aimHelp : 1),
        pad: () => (data.aimHelp ? this.current.aimHelp : 1),
      });
      this.account.play(frameTime);
      this.qualityWatch.frame(frameTime);
      this.world.player.camera.look(look.x, look.y);
      this.alpha = this.loop.advance(frameTime);
    } else if (this.state.phase === 'paused' && this.netWorld) {
      this.alpha = this.loop.advance(frameTime);
    }
    // The match may have ended during the last steps.
    const { phase } = this.state;
    const playing = phase === 'playing';
    const { view } = this;
    this.session.render(view, this.alpha, phase === 'paused' && !this.netWorld ? 0 : frameTime, data.viewMotion, this.calm);

    const { player, weapons } = this.world;
    const spraying = playing && weapons.isFiring && weapons.active.config.fireSound === 'spray';
    this.audio.update(player.movement.position, { inMatch: playing, spraying }, frameTime);
    this.hud.update(this.world);
  }
}
