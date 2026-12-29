/** Repeatable random numbers (mulberry32). The same seed always gives the same sequence. */
export class SeededRandom {
  private state: number;

  constructor(seed = 0) {
    this.state = seed | 0;
  }

  seed(seed: number): void {
    this.state = seed | 0;
  }

  /** From 0 up to, but not including, 1. */
  readonly next = (): number => {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
