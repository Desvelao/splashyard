import type { Settings } from './Settings';

/** Tells the listener now and after every change whether things should move less. Without a choice, the system decides. */
export function followCalm(settings: Settings, listener: (calm: boolean) => void): void {
  const system = window.matchMedia('(prefers-reduced-motion: reduce)');
  const update = (): void => listener(settings.data.calmMotion ?? system.matches);
  settings.follow(update);
  system.addEventListener('change', update);
}
