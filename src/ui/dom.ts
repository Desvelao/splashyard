/** Small helpers for building the user interface. */

import { t } from '../i18n/language';
import { shownName } from '../i18n/names';
import { TEAMS } from '../game/Competitor';

export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

export function box(className: string, ...children: Node[]): HTMLDivElement {
  const node = element('div', className);
  node.append(...children);
  return node;
}

export function button(className: string, text: string, onClick: () => void): HTMLButtonElement {
  const node = element('button', className, text);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

/** Changes a text only if it is another one, so that screen readers do not repeat it. */
export function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

/** Moves the focus to the title of a screen, so that screen readers say it and the Tab key goes on from there. */
export function focusHeading(screen: HTMLElement): void {
  const heading = screen.querySelector('h1');
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus();
}

export const percent = (share: number): string => `${Math.round(share * 100)}%`;

/** A bar that is filled from 0 to 1. */
export function meter(className: string, name: string, share: number): HTMLElement {
  const bar = element('span', className);
  bar.style.setProperty('--value', percent(share));
  const attributes = {
    role: 'meter',
    'aria-label': name,
    'aria-valuemin': '0',
    'aria-valuemax': '100',
    'aria-valuenow': String(Math.round(share * 100)),
    'aria-valuetext': percent(share),
  };
  for (const [attribute, value] of Object.entries(attributes)) bar.setAttribute(attribute, value);
  return bar;
}

/** A two-column list of names and values. */
export function pairs(className: string, rows: ReadonlyArray<readonly [string, string]>): HTMLElement {
  const list = element('dl', className);
  for (const [name, value] of rows) list.append(element('dt', '', name), element('dd', '', value));
  return list;
}

export interface Choice {
  id: string;
  name: string;
  description?: string;
  /** Language of the name, if it is not that of the page. */
  lang?: string;
  /** Shows a round colour sample instead of the name. */
  color?: string;
  /** Trusted markup of an icon. */
  icon?: string;
}

/** A group of cards of which one is selected. */
export class Chooser {
  readonly root = element('fieldset', 'chooser');
  private readonly inputs = new Map<string, HTMLInputElement>();
  private readonly cards = new Map<string, HTMLElement>();
  private readonly description: HTMLElement | null;
  private readonly reasons = new Map<string, string>();

  constructor(
    name: string,
    title: string,
    private readonly choices: readonly Choice[],
    columns: number,
    onChange: (id: string) => void,
    private readonly onLocked: (explanation: string) => void = () => {},
  ) {
    const cards = element('div', 'chooser-cards');
    cards.style.setProperty('--columns', String(columns));
    for (const { id, name: label, color, icon, lang } of choices) {
      const input = element('input');
      input.type = 'radio';
      input.name = name;
      input.addEventListener('change', () => {
        this.select(id);
        onChange(id);
      });
      const card = element('label', color ? 'chooser-card chooser-color' : 'chooser-card');
      card.append(input);
      if (color) {
        card.style.background = color;
        input.setAttribute('aria-label', label);
        card.title = label;
      } else {
        if (icon) card.append(createIcon(icon));
        const text = element('span', '', label);
        if (lang) text.lang = lang;
        card.append(text);
      }
      // Locked cards can be reached, but only explain themselves. Browsers also report a click for the arrow
      // keys, and go back to the previous choice if it is prevented.
      card.addEventListener('click', (event) => {
        const reason = this.reasons.get(id);
        if (!reason) return;
        event.preventDefault();
        this.onLocked(`${label}: ${reason}`);
      });
      cards.append(card);
      this.cards.set(id, card);
      this.inputs.set(id, input);
    }
    this.root.append(element('legend', '', title), cards);
    this.description = choices.some((choice) => choice.description) ? element('p', 'chooser-description') : null;
    if (this.description) {
      this.description.setAttribute('role', 'status');
      this.root.append(this.description);
    }
  }

  get selected(): string {
    return this.choices.find(({ id }) => this.inputs.get(id)?.checked)?.id ?? this.choices[0]!.id;
  }

  /** `reason` tells what is still missing for a choice, or null if it can be chosen. */
  lock(reason: (id: string) => string | null): void {
    this.reasons.clear();
    for (const [id, card] of this.cards) {
      const text = reason(id);
      if (text) this.reasons.set(id, text);
      this.inputs.get(id)!.setAttribute('aria-disabled', String(text !== null));
      card.classList.toggle('chooser-locked', text !== null);
      card.title = text ?? (card.classList.contains('chooser-color') ? card.title : '');
    }
  }

  select(id: string): void {
    const input = this.inputs.get(id);
    if (input) input.checked = true;
    if (this.description) {
      setText(this.description, this.choices.find((choice) => choice.id === id)?.description ?? '');
    }
  }
}

export function createIcon(markup: string): HTMLElement {
  const icon = element('span', 'icon');
  icon.innerHTML = markup;
  icon.setAttribute('aria-hidden', 'true');
  return icon;
}

/** Name in a table of points. Teams also get their symbol. */
export function standingName({ id, name }: { id: string; name: string }): HTMLElement {
  const node = element('span', 'standing-name', shownName(name));
  const team = TEAMS.find((one) => one.id === id);
  if (team) {
    const symbol = element('span', 'team-symbol', team.symbol);
    symbol.setAttribute('aria-hidden', 'true');
    node.prepend(symbol);
  }
  return node;
}

/** A setting that is on or off. */
export class Check {
  readonly root = element('label', 'setting setting-check');
  private readonly input = element('input');

  constructor(title: string, onChange: (on: boolean) => void) {
    this.input.type = 'checkbox';
    this.input.addEventListener('change', () => onChange(this.input.checked));
    this.root.append(this.input, element('span', '', title));
  }

  show(on: boolean): void {
    this.input.checked = on;
  }
}

export interface SliderOptions {
  min: number;
  max: number;
  step: number;
  format(value: number): string;
  onChange(value: number): void;
}

export class Slider {
  readonly root = element('label', 'setting');
  private readonly input = element('input');
  private readonly output = element('output');

  constructor(
    title: string,
    private readonly options: SliderOptions,
  ) {
    const { min, max, step, onChange } = options;
    Object.assign(this.input, { type: 'range', min: String(min), max: String(max), step: String(step) });
    this.input.addEventListener('input', () => onChange(Number(this.input.value)));
    // The input itself says its value.
    this.output.setAttribute('aria-hidden', 'true');
    this.root.append(element('span', 'setting-name', title), this.input, this.output);
  }

  show(value: number): void {
    this.input.value = String(value);
    const text = this.options.format(value);
    this.output.textContent = text;
    this.input.setAttribute('aria-valuetext', text);
  }
}

export interface FieldOptions {
  type?: 'text' | 'password';
  autocomplete?: AutoFill;
  maxLength?: number;
  /** Only digits, and hidden. */
  pin?: boolean;
  optional?: boolean;
}

/** A form with one button. Shows the message of a refusal, and cannot be sent twice at once. */
export class Form {
  readonly root = element('form', 'form');
  private readonly fields = box('form-fields');
  private readonly problem = element('p', 'form-problem');
  private readonly secrets: HTMLInputElement[] = [];

  constructor(submit: string, onSubmit: () => Promise<void>) {
    const send = element('button', 'button-main', submit);
    send.type = 'submit';
    this.problem.setAttribute('role', 'alert');
    this.root.append(this.fields, this.problem, box('menu-row', send));
    this.root.addEventListener('submit', (event) => {
      event.preventDefault();
      if (send.disabled) return;
      send.disabled = true;
      this.problem.textContent = '';
      onSubmit()
        .catch((error: unknown) => {
          this.problem.textContent = error instanceof Error ? error.message : t('Something went wrong. Please try again.');
        })
        .finally(() => (send.disabled = false));
    });
  }

  field(label: string, { type = 'text', autocomplete = 'off', maxLength = 100, pin, optional }: FieldOptions = {}): HTMLInputElement {
    const input = createInput(pin ? 'password' : type, pin ? 6 : maxLength);
    input.autocomplete = pin ? 'off' : autocomplete;
    input.required = !optional;
    if (pin) onlyDigits(input);
    const row = element('label', 'form-field');
    row.append(element('span', '', label), input);
    this.fields.append(row);
    if (type === 'password' && !pin) this.offerToShow(input);
    return input;
  }

  /** Typing mistakes in a password would otherwise only show later, at the next sign-in. One box for all of a form. */
  private offerToShow(input: HTMLInputElement): void {
    this.secrets.push(input);
    if (this.secrets.length > 1) return;
    const show = new Check(t('Show what I type'), (on) => {
      for (const one of this.secrets) one.type = on ? 'text' : 'password';
    });
    this.root.insertBefore(show.root, this.problem);
  }
}

export function createInput(type: string, maxLength: number): HTMLInputElement {
  const input = element('input', 'text-input');
  Object.assign(input, { type, maxLength, spellcheck: false, autocapitalize: 'none' });
  return input;
}

function onlyDigits(input: HTMLInputElement): void {
  input.inputMode = 'numeric';
  input.addEventListener('input', () => (input.value = input.value.replace(/\D/g, '')));
}

/** A single field for a PIN outside a form. */
export function pinInput(): HTMLInputElement {
  const input = createInput('password', 6);
  input.autocomplete = 'off';
  onlyDigits(input);
  return input;
}
