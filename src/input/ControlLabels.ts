import { t } from '../i18n/language';
import type { Settings } from '../settings/Settings';
import { keyName, padButtonName, WEAPON_ACTIONS, type KeyAction, type PadAction } from './bindings';

/** What is used for playing. The mouse always comes with the keyboard. */
export type Device = 'mouse' | 'touch' | 'pad';

/** Not known to TypeScript, because only some browsers have it. */
type WithLayout = Navigator & { keyboard?: { getLayoutMap?(): Promise<ReadonlyMap<string, string>> } };

/** "1 to 8" for digits in a row, otherwise all of them. */
function shortened(keys: readonly string[]): string {
  const inRow = keys.length > 2 && keys.every((key, i) => /^\d$/.test(key) && Number(key) === Number(keys[0]) + i);
  return inRow ? t('{first} to {last}', { first: keys[0]!, last: keys.at(-1)! }) : keys.join(' ');
}

/** Knows the device in use and the names of the chosen keys and buttons, for everything that explains the controls. */
export class ControlLabels {
  private current: Device = 'mouse';
  private pad: string | null = null;
  private layout: ReadonlyMap<string, string> | null = null;
  private readonly listeners: Array<() => void> = [];

  constructor(private readonly settings: Settings) {
    settings.follow(() => this.changed());
    const load = async (): Promise<void> => {
      this.layout = (await (navigator as WithLayout).keyboard?.getLayoutMap?.()) ?? null;
      this.changed();
    };
    // Without it, the names of an American keyboard are shown.
    load().catch(() => {});
  }

  get device(): Device {
    return this.current;
  }

  /** Description of the controller by the browser, or null if there is none. */
  get padId(): string | null {
    return this.pad;
  }

  setDevice(device: Device): void {
    if (device === this.current) return;
    this.current = device;
    this.changed();
  }

  setPad(id: string | null): void {
    if (id === this.pad) return;
    this.pad = id;
    this.changed();
  }

  /** Calls the listener now and after every change. */
  follow(listener: () => void): void {
    this.listeners.push(listener);
    listener();
  }

  /** Empty if there is no such key. */
  key(action: KeyAction, slot = 0): string {
    const code = this.settings.data.keys[action][slot];
    return code ? keyName(code, this.layout) : '';
  }

  button(action: PadAction, slot = 0): string {
    const code = this.settings.data.pad[action][slot];
    return code ? this.buttonName(code) : '';
  }

  buttonName(code: string): string {
    return padButtonName(code, this.pad);
  }

  /** Key or button for the device in use. */
  now(action: KeyAction & PadAction): string {
    if (this.current === 'touch') return '';
    return this.current === 'pad' ? this.button(action) : this.key(action);
  }

  /** Two columns for the help. */
  list(): Array<readonly [control: string, action: string]> {
    if (this.current === 'pad') {
      const [first, second] = [this.button('previous'), this.button('next')];
      const change = first && second ? t('{first} and {second}', { first, second }) : first || second;
      return this.named([
        [t('Left stick'), t('Move. Push far to run')],
        [t('Right stick'), t('Look around')],
        [this.button('use'), t('Use weapon')],
        [change, t('Switch weapon')],
        [this.button('reload'), t('Refill')],
        [this.button('jump'), t('Jump')],
        [this.button('mute'), t('Sound on or off')],
        [this.button('pause'), t('Pause')],
      ]);
    }
    const weapons = WEAPON_ACTIONS.map((action) => this.key(action)).filter(Boolean);
    const look = (['lookUp', 'lookLeft', 'lookDown', 'lookRight'] as const).map((action) => this.key(action)).filter(Boolean);
    return this.named([
      [(['forward', 'left', 'back', 'right'] as const).map((action) => this.key(action)).filter(Boolean).join(' '), t('Move')],
      [[t('Mouse'), ...look].join(' '), t('Look around')],
      [this.key('use'), t('Use weapon')],
      [weapons.length > 0 ? t('{keys}, wheel', { keys: shortened(weapons) }) : t('Wheel'), t('Switch weapon')],
      [this.key('reload'), t('Refill')],
      [this.key('jump'), t('Jump')],
      [this.key('run'), t('Run')],
      [this.key('mute'), t('Sound on or off')],
      ['Esc', t('Pause')],
    ]);
  }

  private named(rows: Array<readonly [string, string]>): Array<readonly [string, string]> {
    return rows.filter(([control]) => control !== '');
  }

  private changed(): void {
    for (const listener of this.listeners) listener();
  }
}
