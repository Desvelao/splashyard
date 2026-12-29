/** The loading screen is part of index.html, so that it appears before any script. */
const screen = document.querySelector<HTMLElement>('#loading');

/** From 0 to 1. */
export function showProgress(share: number): void {
  screen?.style.setProperty('--progress', `${Math.round(share * 100)}%`);
}

export function hideLoading(): void {
  screen?.remove();
}
