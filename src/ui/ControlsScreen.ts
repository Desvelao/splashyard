import { t, tText } from '../i18n/language';
import {
  DEFAULT_KEYS,
  DEFAULT_PAD,
  isKeyCode,
  isPadCode,
  KEY_ACTIONS,
  PAD_ACTIONS,
  rebind,
  SLOTS,
  type Bindings,
  type KeyAction,
  type PadAction,
} from '../input/bindings';
import type { ControlLabels } from '../input/ControlLabels';
import { MOUSE_SPEED, type Settings } from '../settings/Settings';
import { box, button, Check, Chooser, element, Slider } from './dom';

/** Waits for a key, or for a button of the controller. Null if the player has changed their mind. */
export type CaptureNext = (wantsPad: boolean, spot: Element) => Promise<string | null>;

const KEY_HINT = t('Choose a field to change it. The mouse always looks around, the wheel switches weapons, Esc pauses.');
const PAD_HINT = t('Choose a field to change it. The left stick walks, the right stick looks around.');
const NO_PAD_HINT = t('Connect a controller and press any button on it.');

interface Side<A extends string> {
  names: Readonly<Record<A, string>>;
  defaults: Bindings<A>;
  wantsPad: boolean;
  isCode(code: string): boolean;
  current(): Bindings<A>;
  save(bindings: Bindings<A>): void;
  label(action: A, slot: number): string;
}

/** Changing keys and buttons. */
export class ControlsScreen {
  readonly root: HTMLElement;
  private readonly chooser: Chooser;
  private readonly hint = element('p', 'hint controls-hint');
  private readonly keyPart: HTMLElement;
  private readonly padPart: HTMLElement;
  /** Shows the current names in all fields. */
  private readonly updates: Array<() => void> = [];
  /** The controller that the hint was written for. */
  private shownPad: string | null = null;
  private waitingFor: HTMLButtonElement | null = null;

  constructor(
    private readonly settings: Settings,
    private readonly labels: ControlLabels,
    private readonly captureNext: CaptureNext,
    onDone: () => void,
  ) {
    const devices = [{ id: 'keys', name: t('Keyboard and mouse') }, { id: 'pad', name: t('Controller') }];
    this.chooser = new Chooser('bindings', t('Change the controls of'), devices, 2, () => this.showSide());
    const keys: Side<KeyAction> = {
      names: KEY_ACTIONS,
      defaults: DEFAULT_KEYS,
      wantsPad: false,
      isCode: isKeyCode,
      current: () => settings.data.keys,
      save: (keys) => settings.change({ keys }),
      label: (action, slot) => labels.key(action, slot),
    };
    const pad: Side<PadAction> = {
      names: PAD_ACTIONS,
      defaults: DEFAULT_PAD,
      wantsPad: true,
      isCode: isPadCode,
      current: () => settings.data.pad,
      save: (pad) => settings.change({ pad }),
      label: (action, slot) => labels.button(action, slot),
    };
    this.keyPart = this.createList(keys);
    this.padPart = box('', this.createList(pad), this.createPadSettings());
    const reset = button('button', t('Back to normal'), () => {
      if (this.chooser.selected === 'pad') pad.save(DEFAULT_PAD);
      else keys.save(DEFAULT_KEYS);
      this.showHint();
    });
    this.hint.setAttribute('role', 'status');
    this.root = box(
      'panel panel-controls',
      element('h1', '', t('Keys and buttons')),
      this.chooser.root,
      this.keyPart,
      this.padPart,
      this.hint,
      box('menu-row', reset, button('button-main', t('Done'), onDone)),
    );
    labels.follow(() => {
      for (const update of this.updates) update();
      // An explanation stays until something else is done.
      if (labels.padId !== this.shownPad) this.showHint();
    });
    this.showSide();
  }

  /** Call when the screen is opened. */
  enter(): void {
    this.chooser.select(this.labels.device === 'pad' ? 'pad' : 'keys');
    this.showSide();
  }

  private showSide(): void {
    const isPad = this.chooser.selected === 'pad';
    this.keyPart.hidden = isPad;
    this.padPart.hidden = !isPad;
    this.showHint();
  }

  private showHint(text?: string): void {
    this.shownPad = this.labels.padId;
    const usual = this.chooser.selected === 'keys' ? KEY_HINT : this.labels.padId === null ? NO_PAD_HINT : PAD_HINT;
    this.hint.textContent = text ?? usual;
  }

  private createList<A extends string>(side: Side<A>): HTMLElement {
    const list = box('bindings');
    const actions = Object.keys(side.names) as A[];
    // Filled from top to bottom.
    list.style.setProperty('--rows', String(Math.ceil(actions.length / 2)));
    for (const action of actions) {
      const row = box('binding', element('span', 'binding-name', tText(side.names[action])));
      for (let slot = 0; slot < SLOTS; slot++) {
        const field: HTMLButtonElement = button('button binding-key', '', () => void this.change(side, action, slot, field));
        this.updates.push(() => {
          if (field === this.waitingFor) return;
          const name = side.label(action, slot);
          field.textContent = name || '–';
          field.setAttribute('aria-label', `${tText(side.names[action])}, ${slot + 1}: ${name || t('nothing')}`);
        });
        row.append(field);
      }
      list.append(row);
    }
    return list;
  }

  private async change<A extends string>(side: Side<A>, action: A, slot: number, field: HTMLButtonElement): Promise<void> {
    const name = tText(side.names[action]);
    // Ends another field that is waiting, before this one begins.
    const next = this.captureNext(side.wantsPad, field);
    await Promise.resolve();
    this.waitingFor = field;
    field.textContent = '...';
    field.classList.add('binding-waiting');
    this.showHint(
      side.wantsPad
        ? t('Press a button of the controller for "{action}". Esc cancels.', { action: name })
        : t('Press a key for "{action}", or click the field with a mouse button. Esc cancels.', { action: name }),
    );
    const code = await next;
    field.classList.remove('binding-waiting');
    if (this.waitingFor === field) this.waitingFor = null;
    let problem: string | undefined;
    if (code !== null) {
      const result = rebind(side.current(), side.defaults, action, slot, code, side.isCode);
      if ('bindings' in result) side.save(result.bindings);
      else if (result.refusal === 'reserved') problem = t('This key is needed by the browser. Please take another one.');
      else problem = t('This is the only one for "{action}". Give that another one first.', { action: tText(side.names[result.by]) });
    }
    for (const update of this.updates) update();
    if (this.waitingFor === null) this.showHint(problem);
  }

  private createPadSettings(): HTMLElement {
    const { settings } = this;
    const speed = new Slider(t('Controller speed'), {
      ...MOUSE_SPEED,
      step: 0.05,
      format: (value) => `${Math.round(value * 100)}%`,
      onChange: (padSpeed) => settings.change({ padSpeed }),
    });
    const help = new Check(t('Help with aiming'), (aimHelp) => settings.change({ aimHelp }));
    settings.follow(({ padSpeed, aimHelp }) => {
      speed.show(padSpeed);
      help.show(aimHelp);
    });
    return box('pad-settings', speed.root, help.root);
  }
}
