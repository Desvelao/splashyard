import { t, translated, tText } from '../i18n/language';
import { nameField } from './nameField';
import { shownName, shownPlayer } from '../i18n/names';
import type { Account, TogetherAccess } from '../account/Account';
import { BOT_LEVEL_CHOICES, type BotLevel } from '../bots/BotConfig';
import { DEFAULT_LOOK } from '../characters/CharacterLook';
import { TEAMS } from '../game/Competitor';
import { MAPS } from '../maps/maps';
import { randomName, type PlayerName } from '../net/names';
import { ONLINE, ONLINE_MODES, type ClientMessages, type RoomInfo, type RosterEntry } from '../net/protocol';
import type { Settings } from '../settings/Settings';
import type { ColorName } from '../style/VisualStyle';
import { describeChoice, MatchOptions, type MatchChoice } from './MatchOptions';
import { box, button, Chooser, element, pinInput, setText } from './dom';

export interface OnlineActions {
  /** `pin` is null if nobody has to type one. */
  onCreateRoom(name: PlayerName, pin: string | null): void;
  onJoinRoom(code: string, name: PlayerName, pin: string | null): void;
  onSignIn(): void;
  onLeaveRoom(): void;
  onRoomMessage<T extends keyof ClientMessages>(type: T, message: ClientMessages[T]): void;
}

const CODE_LENGTH = 6;

/** Why someone cannot play together at the moment. */
const REFUSALS: Partial<Record<TogetherAccess, string>> = {
  'sign-in': t('Sign in to play together with others.'),
  choose: t('First choose who is playing.'),
  never: t('Playing together is switched off for you. Your parents can change this.'),
  time: t('That was all the playing time for today. See you tomorrow!'),
  'no-pin': t('Your parents have to choose a PIN first.'),
};

/** The screens for playing with others: entering a room, and the room itself. */
export class OnlineScreens {
  readonly together: HTMLElement;
  readonly room: HTMLElement;
  private readonly nameLabel = element('strong', 'online-name');
  private readonly codeInput = element('input', 'code-input');
  private readonly enterButtons: HTMLButtonElement[] = [];
  private busy = false;
  /** Disables "Join" without a complete code, and while connecting. */
  private updateJoin = (): void => {};

  private readonly code = element('strong', 'room-code');
  private readonly members = element('ul', 'room-members');
  private readonly hostPart = element('div');
  private readonly summary = element('p', 'menu-text');
  private readonly waiting = element('p', 'hint');
  private readonly map: Chooser;
  private readonly mode: Chooser;
  private readonly minutes: Chooser;
  private readonly bots: Chooser;
  private readonly options: MatchOptions;
  private readonly start: HTMLButtonElement;
  private readonly lock: HTMLButtonElement;
  private readonly team: HTMLButtonElement;
  private readonly rename = button('button', t('Another name'), () => {
    this.newName();
    this.sendProfile();
  });
  private info: RoomInfo | null = null;
  /** People whose name and costume are not shown here. Forgotten with the room. */
  private readonly hidden = new Set<string>();
  private readonly pin = pinInput();
  private ownName!: HTMLElement;
  /** The same field inside a room, where the others learn the name at once. */
  private readonly roomName = nameField((onlineName) => {
    this.settings.change({ onlineName });
    this.sendProfile();
  });
  private readonly pinRow = element('label', 'online-row pin-row');
  private readonly refusal = element('p', 'menu-text');
  private readonly signIn: HTMLButtonElement;
  private readonly entrance = box('');

  constructor(
    private readonly settings: Settings,
    private readonly account: Account,
    private readonly css: (color: ColorName) => string,
    private readonly actions: OnlineActions,
    back: HTMLElement,
  ) {
    this.signIn = button('button-main', t('Sign in'), () => actions.onSignIn());
    this.together = this.createTogether(back);

    const send = (choice: MatchChoice): void =>
      actions.onRoomMessage('configure', {
        map: this.map.selected,
        mode: this.mode.selected,
        minutes: Number(this.minutes.selected),
        botLevel: this.bots.selected as BotLevel,
        ...choice,
      });
    const configure = (): void => {
      const { botCount, weapons, hitZones } = this.info!.config;
      send({ botCount, weapons, hitZones });
    };
    const names = (entries: ReadonlyArray<{ id: string; name: string }>) => entries.map(({ id, name }) => ({ id, name }));
    this.map = new Chooser('room-map', t('Map'), translated(names(MAPS)), 3, configure);
    this.mode = new Chooser('room-mode', t('Game'), translated(names(ONLINE_MODES)), 3, configure);
    const times = ONLINE.minutes.map((minutes) => ({ id: String(minutes), name: t('{minutes} minutes', { minutes }) }));
    this.minutes = new Chooser('room-minutes', t('Time'), times, 3, configure);
    this.bots = new Chooser('room-bots', t('Bots'), translated(BOT_LEVEL_CHOICES), 5, configure);
    this.start = button('button-main', t('Start'), () => actions.onRoomMessage('start', null));
    this.lock = button('button', '', () => actions.onRoomMessage('lock', !this.info?.locked));
    this.team = button('button', t('Change team'), () => actions.onRoomMessage('team', null));
    const main = box('', this.map.root, this.mode.root, this.minutes.root, this.bots.root);
    this.options = new MatchOptions('room', main, send);
    main.append(box('menu-row', this.options.opener), box('menu-row', this.start, this.lock));
    this.waiting.setAttribute('role', 'status');
    this.room = this.createRoom();
    settings.follow(() => this.showName());
    account.follow(() => this.showAccess());
  }

  /** While connecting, nothing can be pressed twice. */
  setBusy(busy: boolean): void {
    this.busy = busy;
    for (const one of this.enterButtons) one.disabled = busy;
    this.updateJoin();
  }

  /** Like "Done" on the page about bots and weapons. */
  closeOptions(): void {
    this.options.close();
  }

  showRoom(info: RoomInfo): void {
    if (info.code !== this.info?.code) {
      this.hidden.clear();
      this.options.close(false);
    }
    this.info = info;
    const isHost = info.host === info.you;
    const mode = ONLINE_MODES.find(({ id }) => id === info.config.mode);
    this.code.textContent = info.code;
    this.hostPart.hidden = !isHost;
    this.summary.hidden = this.waiting.hidden = isHost;
    this.showConfig(info, tText(mode?.name ?? ''));
    this.options.show(info.config, info.weaponRules, mode);
    setText(this.waiting, info.playing ? t('A match is running.') : t('The host starts the match.'));
    this.start.disabled = info.playing;
    this.lock.textContent = info.locked ? t('Open the room') : t('Lock the room');
    this.team.hidden = !mode?.teams;
    this.showMembers(info, mode?.teams ?? false);
  }

  /** The list is made anew, so the focus has to go back to where it was. */
  private showMembers(info: RoomInfo, teams: boolean): void {
    const focused = this.members.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    const rows = [...this.members.children];
    const index = rows.findIndex((row) => row.contains(focused));
    this.members.replaceChildren(...info.members.map((member) => this.createMember(member, info, teams)));
    if (!focused) return;
    const buttons = [...this.members.querySelectorAll<HTMLButtonElement>('button:enabled')];
    const { member, action } = focused.dataset;
    // Otherwise the same person, or whoever is in that row now. Never "Start": a controller would press it next.
    const next =
      buttons.find((one) => one.dataset.member === member && one.dataset.action === action) ??
      buttons.find((one) => one.dataset.member === member) ??
      this.members.children[Math.min(index, info.members.length - 1)]?.querySelector<HTMLButtonElement>('button:enabled');
    (next ?? this.rename).focus();
  }

  /** Replaces the name and the costume of hidden people. */
  masked(roster: RosterEntry[]): RosterEntry[] {
    return roster.map((entry) =>
      this.hidden.has(entry.id) ? { ...entry, name: plainName(entry.id), look: DEFAULT_LOOK } : entry,
    );
  }

  /** Call when the screen is opened or left. A PIN must not stay in the field. */
  forgetPin(): void {
    this.pin.value = '';
  }

  private takePin(): string | null {
    const pin = this.pin.value;
    this.forgetPin();
    return this.account.togetherAccess === 'pin' ? pin : null;
  }

  private showAccess(): void {
    const access = this.account.togetherAccess;
    const refusal = REFUSALS[access];
    this.refusal.textContent = refusal ?? '';
    this.refusal.hidden = !refusal;
    this.signIn.hidden = access !== 'sign-in' && access !== 'choose' && access !== 'no-pin';
    this.signIn.textContent = access === 'sign-in' ? t('Sign in') : t('Go there');
    this.entrance.hidden = refusal !== undefined;
    this.pinRow.hidden = access !== 'pin';
    this.ownName.hidden = !this.account.config?.customNames;
    this.roomName.hidden = this.ownName.hidden;
  }

  private get name(): PlayerName {
    const { onlineName } = this.settings.data;
    if (onlineName) return onlineName;
    const name = randomName();
    this.settings.change({ onlineName: name });
    return name;
  }

  private sendProfile(): void {
    this.actions.onRoomMessage('profile', { name: this.name, look: this.settings.data.look });
  }

  private showName(): void {
    this.nameLabel.textContent = shownPlayer(this.name);
  }

  private newName(): void {
    this.settings.change({ onlineName: randomName() });
  }

  private createTogether(back: HTMLElement): HTMLElement {
    const { codeInput, actions } = this;
    codeInput.type = 'text';
    codeInput.maxLength = CODE_LENGTH;
    codeInput.autocomplete = 'off';
    codeInput.spellcheck = false;
    codeInput.placeholder = t('CODE');
    codeInput.setAttribute('aria-label', t('Code of the room'));
    const join = button('button-main', t('Join'), () => actions.onJoinRoom(codeInput.value, this.name, this.takePin()));
    const update = (): void => {
      codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z]/g, '');
      join.disabled = this.busy || codeInput.value.length !== CODE_LENGTH;
    };
    this.updateJoin = update;
    codeInput.addEventListener('input', update);
    codeInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !join.disabled) join.click();
    });
    update();
    const create = button('button-main', t('New room'), () => actions.onCreateRoom(this.name, this.takePin()));
    this.enterButtons.push(create);

    const nameRow = box('online-row', element('span', '', t('Your name:')), this.nameLabel);
    nameRow.append(button('button', t('Another name'), () => this.newName()));
    this.ownName = nameField((onlineName) => this.settings.change({ onlineName }));
    this.pinRow.append(element('span', '', t('A parent types the PIN:')), this.pin);
    this.entrance.append(
      nameRow,
      this.ownName,
      this.pinRow,
      box('online-part', element('p', 'menu-text', t('Open a room and tell your friends the code.')), create),
      box('online-part', element('p', 'menu-text', t('Or type the code of a friend.')), box('online-row', codeInput, join)),
      element('p', 'hint', t('Only people with the code can join. There is no chat.')),
    );
    return box('panel', element('h1', '', t('Play together')), this.refusal, this.signIn, this.entrance, back);
  }

  private createRoom(): HTMLElement {
    const { actions } = this;
    this.hostPart.append(this.options.root);
    return box(
      'panel panel-room',
      element('h1', '', t('Your room')),
      box('room-code-box', element('span', '', t('Code for your friends')), this.code),
      box(
        'room-columns',
        box('', this.members, box('menu-row', this.rename, this.team), this.roomName),
        box('', this.hostPart, this.summary, this.waiting),
      ),
      box('menu-row', button('button', t('Leave the room'), () => actions.onLeaveRoom())),
    );
  }

  private showConfig({ config, weaponRules }: RoomInfo, modeName: string): void {
    const { map, mode, minutes, botCount, botLevel } = config;
    this.map.select(map);
    this.mode.select(mode);
    this.minutes.select(String(minutes));
    this.bots.select(botLevel);
    const levelName = BOT_LEVEL_CHOICES.find(({ id }) => id === botLevel)?.name ?? '';
    const level = botCount === 0 ? '' : ` (${tText(levelName)})`;
    const mapName = tText(MAPS.find(({ id }) => id === map)?.name ?? '');
    this.summary.textContent = t('{mode} in the {map}, {minutes} minutes, {rest}', {
      mode: modeName,
      map: mapName,
      minutes,
      rest: describeChoice(config, weaponRules, level),
    });
  }

  private createMember(member: RoomInfo['members'][number], info: RoomInfo, teams: boolean): HTMLElement {
    const row = element('li', member.id === info.you ? 'standing standing-yours' : 'standing');
    const dot = element('span', 'standing-color');
    const team = TEAMS.find(({ id }) => id === member.team);
    dot.style.background = this.css(teams && team ? team.color : this.hidden.has(member.id) ? DEFAULT_LOOK.color : member.look.color);
    const notes = [
      ...(member.id === info.you ? [t('you')] : []),
      ...(member.id === info.host ? [t('host')] : []),
      ...(member.away ? [t('connection lost')] : []),
      ...(member.reports > 0 ? [member.reports === 1 ? t('1 person asks to remove') : t('{count} people ask to remove', { count: member.reports })] : []),
    ];
    const isHidden = this.hidden.has(member.id);
    const name = shownName(isHidden ? plainName(member.id) : member.name);
    const label = element('span', 'standing-name', name + (notes.length ? ` (${notes.join(', ')})` : ''));
    // Not only by the colour of the dot.
    if (teams && team) {
      const symbol = element('span', 'team-symbol', team.symbol);
      symbol.setAttribute('aria-hidden', 'true');
      label.prepend(symbol);
      label.append(element('span', 'hidden-text', `, ${tText(team.name)}`));
    }
    row.append(dot, label);
    if (member.id === info.you) return row;
    const hide = button('button button-tiny', isHidden ? t('Show') : t('Hide'), () => {
      if (!this.hidden.delete(member.id)) this.hidden.add(member.id);
      if (this.info) this.showRoom(this.info);
    });
    hide.title = t('Hides the name and the costume, only for you');
    hide.setAttribute('aria-label', isHidden ? t('Show {name}', { name }) : t('Hide {name}', { name }));
    mark(hide, member.id, 'hide');
    row.append(hide);
    if (info.host !== info.you && member.id !== info.host) {
      const ask = button('button button-tiny', member.reported ? t('Asked') : t('Ask to remove'), () =>
        this.actions.onRoomMessage('report', member.id),
      );
      ask.title = t('Asks the host to remove this player. Nobody else learns that it was you.');
      ask.disabled = member.reported;
      ask.setAttribute('aria-label', member.reported ? t('Asked to remove {name}', { name }) : t('Ask to remove {name}', { name }));
      mark(ask, member.id, 'ask');
      row.append(ask);
    }
    if (info.host === info.you) {
      const remove = button('button button-tiny', t('Remove'), () => this.actions.onRoomMessage('remove', member.id));
      remove.setAttribute('aria-label', t('Remove {name}', { name }));
      mark(remove, member.id, 'remove');
      row.append(remove);
    }
    return row;
  }
}

/** Says what a button in the list of members is for, so that it can be found again. */
function mark(node: HTMLElement, member: string, action: string): void {
  Object.assign(node.dataset, { member, action });
}

/** For hidden people: the number that the server gave them. English, like all names until they are shown. */
function plainName(id: string): string {
  return `Player ${id.replace(/\D/g, '')}`;
}
