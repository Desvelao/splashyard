import { t } from '../i18n/language';
import { followCalm } from '../settings/calmMotion';
import { TEXT_SIZES, type Settings, type SettingsData, type TextSize } from '../settings/Settings';
import { box, button, Check, Chooser, element } from './dom';

const SIZE_NAMES: Record<TextSize, string> = { normal: t('Normal'), large: t('Large'), largest: t('Largest') };

type Flag = { [K in keyof SettingsData]: SettingsData[K] extends boolean ? K : never }[keyof SettingsData];

/** Options for everybody who finds the game too small, too lively or too hard to control. */
export class EasierScreen {
  readonly root: HTMLElement;

  constructor(
    private readonly settings: Settings,
    onDone: () => void,
  ) {
    const sizes = TEXT_SIZES.map((id) => ({ id, name: SIZE_NAMES[id] }));
    const textSize = new Chooser('text-size', t('Text size'), sizes, 3, (id) =>
      settings.change({ textSize: TEXT_SIZES.find((size) => size === id) }),
    );
    const calm = new Check(t('Less movement on the screen'), (calmMotion) => settings.change({ calmMotion }));
    followCalm(settings, (isCalm) => calm.show(isCalm));
    settings.follow((data) => textSize.select(data.textSize));
    this.root = box(
      'panel',
      element('h1', '', t('Easier to play')),
      textSize.root,
      calm.root,
      this.check(t('Messages stay longer'), 'longMessages'),
      this.check(t('Press once to spray, and again to stop'), 'pressOnce'),
      this.check(t('Always run'), 'alwaysRun'),
      this.check(t('Aiming help for mouse, keys and touch'), 'pointerAimHelp'),
      box('menu-row', button('button-main', t('Done'), onDone)),
    );
  }

  private check(title: string, name: Flag): HTMLElement {
    const check = new Check(title, (on) => this.settings.change({ [name]: on }));
    this.settings.follow((data) => check.show(data[name]));
    return check.root;
  }
}
