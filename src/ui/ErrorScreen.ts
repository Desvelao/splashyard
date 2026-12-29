import { t } from '../i18n/language';
import { MENU_PAD } from '../input/bindings';
import { hideLoading } from './loading';

/** Looked up late, because problems can come before the language is known. */
const problems = () => ({
  graphics: [
    t('This browser cannot draw the game'),
    t('The game needs 3D graphics (WebGL 2). Try another browser, or switch on hardware acceleration in its settings.'),
  ],
  lost: [t('The picture is gone'), t('The graphics of this device have stopped. Loading the game again usually helps.')],
  files: [t('Part of the game is missing'), t('The connection is gone, or there is a new version. Please load the game again.')],
  unexpected: [t('Oh no, something broke!'), t('This is not your fault. Please load the game again.')],
}) as const;

export type Problem = keyof ReturnType<typeof problems>;

/** Milliseconds in which browsers often bring the graphics back by themselves. */
const LOST_PAUSE = 3000;

let shown = false;

/** Covers everything. Works without the rest of the game, so it brings its own styles in index.html. */
export function showError(problem: Problem): void {
  if (shown) return;
  shown = true;
  hideLoading();
  if (document.pointerLockElement) document.exitPointerLock();
  const [title, text] = problems()[problem];
  const screen = document.createElement('div');
  screen.id = 'problem';
  screen.dataset.problem = problem;
  screen.setAttribute('role', 'alert');
  const heading = document.createElement('h1');
  heading.textContent = title;
  const explanation = document.createElement('p');
  explanation.textContent = text;
  const reload = document.createElement('button');
  reload.type = 'button';
  reload.textContent = t('Load again');
  reload.addEventListener('click', () => window.location.reload());
  screen.append(heading, explanation, reload);
  document.body.append(screen);
  // What lies behind must not be used by keyboard or screen reader, nor anything that comes later.
  const isolate = (): void => {
    for (const other of document.body.children) if (other !== screen) other.setAttribute('inert', '');
  };
  isolate();
  new MutationObserver(isolate).observe(document.body, { childList: true });
  reload.focus();
  pressWithController(reload);
}

/** Looks at the controller itself, because the loop of the game may have stopped. */
function pressWithController(button: HTMLButtonElement): void {
  const index = Number(MENU_PAD.press.slice(3));
  // A button that is held already does not count.
  let wasHeld = true;
  const look = (): void => {
    const held = navigator.getGamepads?.().some((pad) => pad?.buttons[index]?.pressed) ?? false;
    if (held && !wasHeld) button.click();
    wasHeld = held;
    requestAnimationFrame(look);
  };
  look();
}

export function watchErrors(): void {
  // Vite reports files that cannot be loaded, for example after an update of the game.
  window.addEventListener('vite:preloadError', () => showError('files'));
  window.addEventListener('error', (event) => {
    // Extensions of the browser also cause errors, which are none of our business.
    if (event.filename.startsWith(window.location.origin)) showError('unexpected');
  });
}

/** Shows a message if the graphics stop and do not come back. */
export function watchGraphics(canvas: HTMLCanvasElement): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  canvas.addEventListener('webglcontextlost', () => {
    timer = setTimeout(() => showError('lost'), LOST_PAUSE);
  });
  canvas.addEventListener('webglcontextrestored', () => clearTimeout(timer));
}
