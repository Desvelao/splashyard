/** Stops everybody else from seeing an event. */
function swallow(event: Event): void {
  event.preventDefault();
  event.stopImmediatePropagation();
}

/**
 * Reports the next key, or the next mouse button that is pressed on `spot`.
 * Reports null for Esc and for a click elsewhere, which then works as usual.
 * With `onlyCancel`, all keys are left alone except for Esc.
 * Returns a function that ends it.
 */
export function captureKey(spot: Element, onlyCancel: boolean, done: (code: string | null) => void): () => void {
  const listening = new AbortController();
  const options = { capture: true, signal: listening.signal };
  const finish = (code: string | null): void => {
    listening.abort();
    done(code);
  };
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.code !== 'Escape' && onlyCancel) return;
      swallow(event);
      // Still held from the press that began this.
      if (event.repeat) return;
      // Letting go of a key can press the focused button.
      window.addEventListener('keyup', swallow, { capture: true, once: true });
      finish(event.code === 'Escape' ? null : event.code);
    },
    options,
  );
  window.addEventListener(
    'mousedown',
    (event) => {
      const isOnSpot = event.target instanceof Node && spot.contains(event.target);
      if (!isOnSpot || onlyCancel) {
        finish(null);
        return;
      }
      swallow(event);
      // The rest of the same click. The next press ends the waiting.
      const rest = new AbortController();
      for (const type of ['click', 'auxclick', 'contextmenu']) {
        window.addEventListener(type, swallow, { capture: true, signal: rest.signal });
      }
      for (const type of ['pointerdown', 'keydown']) {
        window.addEventListener(type, () => rest.abort(), { capture: true, signal: rest.signal });
      }
      finish(`Mouse${event.button}`);
    },
    options,
  );
  return () => listening.abort();
}
