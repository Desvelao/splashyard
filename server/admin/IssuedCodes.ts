/** Milliseconds for which a new recovery code can be read. */
const CODE_SHOWN = 10 * 60 * 1000;

/**
 * New recovery codes, kept in memory for a while to be shown. The panel writes
 * down the results of its buttons, so they must not be results.
 */
export class IssuedCodes {
  private readonly codes = new Map<string, { code: string; expires: number }>();

  add(user: string, code: string): void {
    this.codes.set(user, { code, expires: Date.now() + CODE_SHOWN });
  }

  forget(user: string): void {
    this.codes.delete(user);
  }

  list(): Array<{ title: string; description: string }> {
    for (const [user, { expires }] of this.codes) if (expires < Date.now()) this.codes.delete(user);
    return [...this.codes].map(([title, { code }]) => ({ title, description: code }));
  }
}
