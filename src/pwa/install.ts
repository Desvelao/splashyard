/** Not known to TypeScript, because only some browsers have it. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

/** Whether the game can be installed: not (or it is already), with a button, or by hand as on iPhones and iPads. */
export type InstallWay = 'none' | 'prompt' | 'by-hand';

let offer: InstallPromptEvent | null = null;
const listeners: Array<(way: InstallWay) => void> = [];

function installWay(): InstallWay {
  if (offer) return 'prompt';
  // Only Safari on iPhones and iPads has this. It is true once the game was opened from the home screen.
  return (navigator as Navigator & { standalone?: boolean }).standalone === false ? 'by-hand' : 'none';
}

function setOffer(next: InstallPromptEvent | null): void {
  offer = next;
  for (const listener of listeners) listener(installWay());
}

/** Browsers offer it only once and early, so this belongs into the first script. */
export function watchInstall(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    // The button in the settings asks instead of the browser.
    event.preventDefault();
    setOffer(event as InstallPromptEvent);
  });
  window.addEventListener('appinstalled', () => setOffer(null));
}

/** Calls the listener now and after every change. */
export function followInstall(listener: (way: InstallWay) => void): void {
  listeners.push(listener);
  listener(installWay());
}

/** Lets the browser ask. Every offer can be used once; the browser makes another one if it wants to. */
export function install(): void {
  const current = offer;
  setOffer(null);
  current?.prompt().catch(() => {});
}

/** Stores the game for playing without a connection. Browsers allow this only with HTTPS or on this computer. */
export function registerWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  // Without it, the game is a normal website.
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
