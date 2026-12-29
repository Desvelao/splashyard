import { currentLanguage, pickLanguage, t, tText, useLanguage } from './i18n/language';
import { watchInstall } from './pwa/install';
import { parseSettings, storedSettings } from './settings/storage';
import { showError, watchErrors } from './ui/ErrorScreen';
import { showProgress } from './ui/loading';

// Small on purpose: it shows progress and problems while the rest is loading.
watchErrors();
watchInstall();
showProgress(0.15);

function canDraw(): boolean {
  return document.createElement('canvas').getContext('webgl2') !== null;
}

/** Before the rest of the game, which looks up many texts while it is loading. */
async function chooseLanguage(): Promise<void> {
  const { language } = parseSettings(storedSettings());
  // Without the file, the game is in English.
  await useLanguage(pickLanguage(language, navigator.languages)).catch(() => {});
  document.documentElement.lang = currentLanguage();
  for (const node of document.querySelectorAll('[data-text]')) node.textContent = tText(node.textContent);
  document.querySelector('#game')?.setAttribute('aria-label', t('The world of the game'));
}

async function begin(): Promise<void> {
  await chooseLanguage();
  if (!canDraw()) return showError('graphics');
  const { start } = await import('./start');
  await start();
}

begin().catch((error: unknown) => {
  console.error(error);
  showError(error instanceof TypeError ? 'files' : 'unexpected');
});
