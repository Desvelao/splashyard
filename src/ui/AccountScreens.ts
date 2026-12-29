import { t, tText } from '../i18n/language';
import { nameField } from './nameField';
import { shownPlayer } from '../i18n/names';
import type { Account } from '../account/Account';
import { ApiError } from '../account/callApi';
import {
  ACCOUNT_KINDS,
  ACCOUNT_RULES,
  DAILY_CHOICES,
  type AccountKind,
  type DailyMinutes,
  type ProfileInfo,
  type Reward,
  type TogetherChoice,
} from '../net/accounts';
import { nameText, randomName } from '../net/names';
import { DEFAULT_LOOK } from '../characters/CharacterLook';
import { ACHIEVEMENTS, hasAchievement } from '../progress/achievements';
import { levelOf, levelShare, xpForLevel, type Progress } from '../progress/progress';
import { newAchievements, newItems } from '../progress/unlocks';
import type { Settings } from '../settings/Settings';
import type { ColorName } from '../style/VisualStyle';
import { box, button, Chooser, element, focusHeading, Form, meter } from './dom';

export interface AccountScreensOptions {
  account: Account;
  settings: Settings;
  css(color: ColorName): string;
  /** Leaves the account screens. */
  onDone(): void;
  /** Another page of these screens is shown. */
  onPage(): void;
}

const TOGETHER: ReadonlyArray<{ id: TogetherChoice; name: string }> = [
  { id: 'never', name: t('Never') },
  { id: 'ask', name: t('Ask for the PIN') },
  { id: 'always', name: t('Always') },
];
const DAILY = DAILY_CHOICES.map((minutes) => ({
  id: String(minutes),
  name: minutes === null ? t('No limit') : t('{minutes} min', { minutes }),
}));

const KINDS: Record<AccountKind, { name: string; text: string }> = {
  family: { name: t('Family, with a PIN'), text: t('For parents: one account for the whole family, with limits for children.') },
  regular: { name: t('One person, no PIN'), text: t('One account for one player, without a PIN.') },
};

/** The level and how far it is to the next one. */
export function levelBar({ xp }: Progress): HTMLElement {
  const level = levelOf(xp);
  const missing = xpForLevel(level + 1) - xp;
  return box(
    'level',
    element('strong', '', t('Level {level}', { level })),
    meter('level-bar', t('Way to level {level}', { level: level + 1 }), levelShare(xp)),
    element('span', 'level-next', t('{points} points to level {level}', { points: missing, level: level + 1 })),
  );
}

/** What a match was worth, for the results. */
export function rewardView({ before, after }: Reward, locked: boolean): HTMLElement {
  const news = [
    ...newAchievements(before, after).map(({ sticker, name }) => t('{sticker} New sticker: {name}', { sticker, name: tText(name) })),
    ...newItems(before, after, locked).map((name) => t('🎁 New to wear: {name}', { name: tText(name) })),
  ];
  const list = element('ul', 'reward-news');
  for (const line of news) list.append(element('li', '', line));
  const gained = element('p', 'reward-points', t('+{points} points', { points: after.xp - before.xp }));
  return box('reward', gained, levelBar(after), ...(news.length > 0 ? [list] : []));
}

/** Signing in, choosing who plays, progress, and the parents' area. One panel with changing contents. */
export class AccountScreens {
  readonly root = box('panel panel-account');
  /** Lets parents work without typing the PIN for every step. Forgotten when they leave. */
  private pin: string | null = null;
  /** A code that has not been written down yet. It is shown until then. */
  private recoveryCode: string | null = null;
  /** A code is on its way. */
  private isAsking = false;
  private isOpen = false;

  constructor(private readonly options: AccountScreensOptions) {}

  /** The recovery code is only shown once, so nobody may leave by accident. */
  get isBusy(): boolean {
    return this.isAsking || (this.isOpen && this.recoveryCode !== null);
  }

  /** Call when the panel is opened. */
  enter(): void {
    const { account } = this.options;
    this.isOpen = true;
    if (this.recoveryCode !== null) this.showRecoveryCode();
    else if (!account.info) this.showSignIn();
    else if (!account.profile) this.showPlayers();
    else this.showProfile();
  }

  /** Call when the panel is closed. */
  leave(): void {
    this.isOpen = false;
    this.pin = null;
    this.root.replaceChildren();
  }

  private get isFamily(): boolean {
    return this.options.account.info?.kind !== 'regular';
  }

  private get hasControls(): boolean {
    return this.options.account.config?.parentalControls ?? false;
  }

  private show(title: string, ...children: Node[]): void {
    this.options.onPage();
    this.root.replaceChildren(element('h1', '', title), ...children);
    const field = this.root.querySelector<HTMLInputElement>('input:not([type=radio])');
    if (field) field.focus();
    else focusHeading(this.root);
  }

  private row(...buttons: Array<HTMLElement | null>): HTMLElement {
    return box('menu-row', ...buttons.filter((one) => one !== null));
  }

  private back(action = this.options.onDone): HTMLButtonElement {
    return button('button', t('Back'), action);
  }

  private showSignIn(): void {
    const { account } = this.options;
    const form = new Form(t('Sign in'), async () => {
      await account.act('/sign-in', { user: user.value, password: password.value });
      this.enter();
    });
    const user = form.field(t('User name'), { autocomplete: 'username', maxLength: 20 });
    const password = form.field(t('Password'), { type: 'password', autocomplete: 'current-password' });
    this.show(
      t('Sign in'),
      element(
        'p',
        'menu-text',
        account.progression ? t('With an account, your points, stickers and costumes are kept.') : t('With an account, your player and costume are kept.'),
      ),
      form.root,
      this.row(
        this.back(),
        account.config?.signup === 'open' ? button('button', t('New account'), () => this.showSignUp()) : null,
        button('button', t('Forgot the password?'), () => this.showRecover()),
      ),
    );
  }

  private showSignUp(): void {
    const { account, settings } = this.options;
    const kinds = account.config?.accounts ?? ['family'];
    let kind = kinds[0]!;
    const form = new Form(t('Create account'), async () => {
      await this.askForCode(() =>
        account.act('/sign-up', {
          kind,
          user: user.value,
          password: password.value,
          pin: (kind === 'family' && pin?.value) || null,
          name: settings.data.onlineName ?? randomName(),
          look: settings.data.look,
        }),
      );
    });
    const user = form.field(t('Made-up user name'), { autocomplete: 'username', maxLength: 20 });
    const password = form.field(t('Password (at least {count} characters)', { count: ACCOUNT_RULES.password.min }), {
      type: 'password',
      autocomplete: 'new-password',
    });
    const pin = this.hasControls ? form.field(t('PIN for the parents (4 to 6 digits)'), { pin: true }) : null;
    const text = element('p', 'menu-text');
    const choose = (wanted: AccountKind): void => {
      kind = wanted;
      text.textContent = KINDS[kind].text;
      if (!pin) return;
      pin.required = kind === 'family';
      pin.closest('label')!.hidden = kind !== 'family';
    };
    const chooser = new Chooser('account-kind', t('Who is it for?'), ACCOUNT_KINDS.map((id) => ({ id, name: KINDS[id].name })), 2, (id) =>
      choose(id as AccountKind),
    );
    chooser.select(kind);
    choose(kind);
    this.show(
      t('New account'),
      ...(kinds.length > 1 ? [chooser.root] : []),
      text,
      form.root,
      element('p', 'hint', t('Please do not use a real name, or a password that you use anywhere else.')),
      element('p', 'hint', t('This server keeps the user name, the player, the points and the settings for children, until you delete the account.')),
      this.row(this.back(() => this.showSignIn())),
    );
  }

  private showRecover(): void {
    const { account } = this.options;
    const form = new Form(t('Save'), async () => {
      await this.askForCode(() =>
        account.act('/recover', {
          user: user.value,
          recoveryCode: code.value,
          password: password.value,
          pin: pin?.value || null,
        }),
      );
    });
    const user = form.field(t('User name'), { autocomplete: 'username', maxLength: 20 });
    const code = form.field(t('Recovery code'), { maxLength: 30 });
    const password = form.field(t('New password'), { type: 'password', autocomplete: 'new-password' });
    const pin = this.hasControls ? form.field(t('New PIN, only for families (empty: keep the old one)'), { pin: true, optional: true }) : null;
    this.show(
      t('Forgot the password?'),
      element('p', 'menu-text', t('You need the recovery code: the one that was shown with the new account, or one from the administrator.')),
      form.root,
      this.row(this.back(() => this.showSignIn())),
    );
  }

  /** Signing up and recovering answer with a new code, which must not get lost on the way. */
  private async askForCode(ask: () => Promise<{ recoveryCode: string }>): Promise<void> {
    this.isAsking = true;
    try {
      this.recoveryCode = (await ask()).recoveryCode;
    } finally {
      this.isAsking = false;
    }
    // Otherwise it is shown when the panel is opened again.
    if (this.isOpen) this.showRecoveryCode();
  }

  private showRecoveryCode(): void {
    this.show(
      t('Write this down!'),
      element('p', 'menu-text', t('If you forget the password, only this code helps. It is not shown again.')),
      element('p', 'recovery-code', this.recoveryCode!),
      this.row(
        this.copyButton(this.recoveryCode!),
        button('button-main', t('I have written it down'), () => {
          this.recoveryCode = null;
          this.enter();
        }),
      ),
    );
  }

  /** Browsers allow copying only over HTTPS or on this computer. */
  private copyButton(code: string): HTMLButtonElement | null {
    if (!navigator.clipboard) return null;
    const copy = button('button', t('Copy the code'), () => {
      navigator.clipboard.writeText(code).then(
        () => (copy.textContent = t('Copied')),
        () => (copy.textContent = t('Please write it down')),
      );
    });
    return copy;
  }

  private showPlayers(): void {
    const { account, css } = this.options;
    const list = box('players');
    for (const profile of account.info?.profiles ?? []) {
      const choice = button('button player', '', () => {
        account.choose(profile.id);
        this.options.onDone();
      });
      const dot = element('span', 'standing-color');
      dot.style.background = css(profile.look.color);
      choice.append(dot, element('span', 'player-name', shownPlayer(profile.name)));
      if (account.progression) choice.append(t('Level {level}', { level: levelOf(profile.progress.xp) }));
      list.append(choice);
    }
    this.show(t('Who is playing?'), list, this.row(this.back(), this.manageButton(), this.signOutButton()));
  }

  private showProfile(): void {
    const { account } = this.options;
    const { info, profile } = account;
    if (!info || !profile) return this.enter();
    const { progress } = profile;
    const stickers = box('stickers');
    for (const { id, name, description, sticker } of ACHIEVEMENTS) {
      const has = hasAchievement(progress, id);
      const card = box(has ? 'sticker sticker-earned' : 'sticker', element('span', 'sticker-picture', sticker));
      card.append(element('strong', '', tText(name)), element('span', '', tText(description)));
      if (!has) card.append(element('span', 'hidden-text', t('Not earned yet')));
      stickers.append(card);
    }
    const rename = button('button button-tiny', t('Another name'), () => {
      const name = randomName();
      this.options.settings.change({ onlineName: name });
      title.textContent = shownPlayer(name);
    });
    const title = element('strong', 'online-name', shownPlayer(profile.name));
    this.show(
      this.isFamily && account.progression ? t('Your progress') : t('Your account'),
      box('online-row', title, rename),
      ...(account.config?.customNames
        ? [
            nameField((onlineName) => {
              this.options.settings.change({ onlineName });
              title.textContent = onlineName;
            }),
          ]
        : []),
      ...(account.progression ? [levelBar(progress), stickers] : []),
      this.row(
        this.back(),
        info.profiles.length > 1 ? button('button', t('Somebody else'), () => this.showPlayers()) : null,
        this.manageButton(),
        this.signOutButton(),
      ),
    );
  }

  private signOutButton(): HTMLButtonElement {
    return button('button', t('Sign out'), () => {
      void this.options.account.act('/sign-out', {}).then(this.options.onDone, (error: unknown) => {
        const problem = element('p', 'form-problem', messageOf(error));
        problem.setAttribute('role', 'alert');
        this.root.append(problem);
      });
    });
  }

  private manageButton(): HTMLButtonElement {
    return button('button', this.isFamily ? t('Parents') : t('Manage'), () => this.showGate());
  }

  /** Children stop here. */
  private showGate(): void {
    const { account } = this.options;
    const { info } = account;
    if (!info) return this.enter();
    if (!this.hasControls || !this.isFamily) return this.showManage();
    if (!info.hasPin) return this.showNewPin();
    const form = new Form(t('Open'), async () => {
      await account.act('/check-pin', { pin: pin.value });
      this.pin = pin.value;
      this.showManage();
    });
    const pin = form.field(t('PIN'), { pin: true });
    this.show(t('For parents'), form.root, this.row(this.back(() => this.enter())));
  }

  /** The first PIN needs the password; afterwards the old PIN is known here. */
  private showNewPin(): void {
    const { account } = this.options;
    const { pin: old } = this;
    const form = new Form(t('Save'), async () => {
      await account.act('/pin', { pin: pin.value, secret: old ?? password!.value });
      this.pin = pin.value;
      this.showManage();
    });
    const password = old ? null : form.field(t('Password'), { type: 'password', autocomplete: 'current-password' });
    const pin = form.field(t('New PIN (4 to 6 digits)'), { pin: true });
    this.show(
      t('PIN for the parents'),
      element('p', 'menu-text', t('The PIN protects the settings for children. Keep it to yourself.')),
      form.root,
      this.row(this.back(() => (old ? this.showManage() : this.enter()))),
    );
  }

  /** Also the way to sign out a lost tablet, and to get a new recovery code. */
  private showNewPassword(): void {
    const { account } = this.options;
    const form = new Form(t('Save'), async () => {
      await this.askForCode(() => account.act('/password', { current: current.value, password: password.value, pin: this.pin }));
    });
    const current = form.field(t('Password'), { type: 'password', autocomplete: 'current-password' });
    const password = form.field(t('New password'), { type: 'password', autocomplete: 'new-password' });
    this.show(
      t('Change the password'),
      element('p', 'menu-text', t('All other devices are signed out, and you get a new recovery code.')),
      form.root,
      this.row(this.back(() => this.showManage())),
    );
  }

  private showManage(selected = this.options.account.profile?.id): void {
    const { account } = this.options;
    const { info } = account;
    if (!info) return this.enter();
    const { profiles } = info;
    const profile = profiles.find(({ id }) => id === selected) ?? profiles[0]!;
    const parts: Node[] = [];
    if (profiles.length > 1) {
      const names = profiles.map(({ id, name }) => ({ id, name: shownPlayer(name) }));
      const players = new Chooser('managed', t('Player'), names, 3, (id) => {
        this.showManage(id);
        // The page is new, but the player is still choosing.
        this.root.querySelector<HTMLInputElement>('input[name=managed]:checked')?.focus();
      });
      players.select(profile.id);
      parts.push(players.root);
    }
    if (this.pin) parts.push(...this.createLimits(profile, this.pin));
    const guests = account.config?.guests;
    if (this.hasControls && this.isFamily && guests !== 'none') {
      const warning =
        guests === 'alone'
          ? t('Signed out, anybody can still play alone, without the playing time limit. Whoever runs the server can switch this off.')
          : t('Signed out, anybody can still play, also with others, without these limits. Whoever runs the server can switch this off.');
      parts.push(element('p', 'hint', warning));
    }
    const name = shownPlayer(profile.name);
    const canAdd = this.isFamily && profiles.length < ACCOUNT_RULES.maxProfiles;
    this.show(
      this.isFamily ? t('For parents') : t('Your account'),
      ...parts,
      this.row(
        canAdd ? button('button', t('New player'), () => this.addPlayer()) : null,
        button('button', t('Change the password'), () => this.showNewPassword()),
        this.hasControls && this.isFamily ? button('button', t('Change the PIN'), () => this.showNewPin()) : null,
      ),
      this.row(
        button('button', t('Delete progress'), () =>
          this.confirm(t('Delete all points and stickers of {name}?', { name }), (secret) =>
            account.act('/profile/reset', { profile: profile.id, secret }),
          ),
        ),
        profiles.length > 1
          ? button('button', t('Delete player'), () =>
              this.confirm(t('Delete {name} with all points and stickers?', { name }), (secret) =>
                account.act('/profile/delete', { profile: profile.id, secret }),
              ),
            )
          : null,
        button('button', t('Delete account'), () =>
          this.confirm(t('Delete the whole account with everything in it?'), (secret) =>
            account.act('/delete-account', { secret }),
          ),
        ),
      ),
      this.row(button('button-main', t('Done'), () => this.finishManaging())),
    );
  }

  private createLimits(profile: ProfileInfo, pin: string): Node[] {
    const { account } = this.options;
    const problem = element('p', 'form-problem');
    problem.setAttribute('role', 'alert');
    const stored = (): ProfileInfo => account.info?.profiles.find(({ id }) => id === profile.id) ?? profile;
    let last: Promise<void> = Promise.resolve();
    // One after the other: every message contains both limits, so it needs the answer to the one before.
    const save = (changes: { together?: TogetherChoice; dailyMinutes?: DailyMinutes }): void => {
      problem.textContent = '';
      const mine = last.then(async () => {
        try {
          const { together, dailyMinutes } = { ...stored(), ...changes };
          await account.act('/profile/limits', { profile: profile.id, together, dailyMinutes, pin });
        } catch (error) {
          problem.textContent = t('Not saved: {problem}', { problem: messageOf(error) });
        }
        // Otherwise a newer choice is still on its way.
        if (last === mine) showStored();
      });
      last = mine;
    };
    const together = new Chooser('limit-together', t('Playing together with others'), TOGETHER, 3, (id) =>
      save({ together: TOGETHER.find((one) => one.id === id)!.id }),
    );
    const daily = new Chooser('limit-daily', t('Playing time per day'), DAILY, 4, (id) =>
      save({ dailyMinutes: DAILY_CHOICES.find((minutes) => String(minutes) === id) ?? null }),
    );
    const showStored = (): void => {
      const { together: who, dailyMinutes } = stored();
      together.select(who);
      daily.select(String(dailyMinutes));
    };
    showStored();
    return [together.root, daily.root, problem];
  }

  /** A new player begins with a name and a look by chance. */
  private addPlayer(): void {
    const { account } = this.options;
    const add = async (secret: string): Promise<void> => {
      const { info } = account;
      const taken = info?.profiles.map(({ name }) => nameText(name)) ?? [];
      let name = randomName();
      while (taken.includes(nameText(name))) name = randomName();
      await account.act('/profile/add', { name, look: DEFAULT_LOOK, secret });
      this.showManage(account.info?.profiles.at(-1)?.id);
    };
    this.confirm(t('Add another player to this account?'), add, true);
  }

  private confirm(question: string, action: (secret: string) => Promise<unknown>, staysThere = false): void {
    const form = new Form(t('Yes'), async () => {
      await action(this.pin ?? password?.value ?? '');
      if (staysThere) return;
      if (this.options.account.info) this.showManage();
      else this.options.onDone();
    });
    const password = this.pin ? null : form.field(t('Password'), { type: 'password', autocomplete: 'current-password' });
    this.show(t('Are you sure?'), element('p', 'menu-text', question), form.root, this.row(button('button', t('No'), () => this.showManage())));
  }

  private finishManaging(): void {
    this.pin = null;
    this.enter();
  }
}

function messageOf(error: unknown): string {
  return error instanceof ApiError ? error.message : t('Something went wrong. Please try again.');
}
