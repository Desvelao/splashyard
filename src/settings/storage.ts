import { APP_ID } from '../app';

export const SETTINGS_KEY = `${APP_ID}-settings`;

/** What was stored, or nothing. Damaged data counts as missing. */
export function parseSettings(text: string | null): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(text ?? '{}');
    if (typeof parsed === 'object' && parsed !== null) return parsed as Record<string, unknown>;
  } catch {
    // See above.
  }
  return {};
}

/** Storage can be blocked by browser settings. */
export function storedSettings(): string | null {
  try {
    return localStorage.getItem(SETTINGS_KEY);
  } catch {
    return null;
  }
}
