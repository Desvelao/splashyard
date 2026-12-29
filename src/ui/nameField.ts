import { t } from '../i18n/language';
import { cleanName, NAME_LENGTH } from '../net/names';
import { box, button, createInput, element } from './dom';

/** A field for an own name, for servers that allow it. */
export function nameField(onSave: (name: string) => void): HTMLElement {
  const input = createInput('text', NAME_LENGTH.max);
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('aria-label', t('Your own name'));
  input.placeholder = t('Your own name');
  const problem = element('p', 'form-problem');
  problem.setAttribute('role', 'alert');
  const save = (): void => {
    const name = cleanName(input.value);
    problem.textContent = name ? '' : t('Use 2 to 16 letters or numbers.');
    if (!name) return;
    input.value = '';
    onSave(name);
  };
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') save();
  });
  return box('own-name', box('online-row', input, button('button', t('Save'), save)), problem);
}
