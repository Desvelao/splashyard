/**
 * Browsers tell from which website a request comes. Only the game's own page
 * may talk to the server; other websites that are open in the same browser
 * must not be able to. Programs other than browsers send no origin.
 */
export function isSameSite(headers: Pick<Headers, 'get'>): boolean {
  const origin = headers.get('origin');
  if (!origin) return true;
  // The web server in front passes the address on that the browser has used.
  const host = headers.get('x-forwarded-host') ?? headers.get('host');
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
