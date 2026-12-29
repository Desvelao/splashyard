export type MatchPhase = 'intro' | 'running' | 'over';

/** The clock of one round: a short countdown, then the match itself. */
export class Match {
  private introLeft: number;
  private left: number;

  /** Both in seconds. */
  constructor(
    readonly duration: number,
    readonly intro = 0,
  ) {
    this.introLeft = intro;
    this.left = duration;
  }

  get phase(): MatchPhase {
    if (this.introLeft > 0) return 'intro';
    return this.left > 0 ? 'running' : 'over';
  }

  get isOver(): boolean {
    return this.phase === 'over';
  }

  /** The share of the match that is over, from 0 to 1. */
  get progress(): number {
    return 1 - this.left / this.duration;
  }

  /** Whole seconds, as shown to the player. */
  get secondsLeft(): number {
    return wholeSeconds(this.left);
  }

  get introSecondsLeft(): number {
    return wholeSeconds(this.introLeft);
  }

  step(dt: number): void {
    if (this.introLeft > 0) this.introLeft = countDown(this.introLeft, dt);
    else this.left = countDown(this.left, dt);
  }

  /** Ends the match before the time is up. */
  finish(): void {
    this.introLeft = this.left = 0;
  }

  reset(): void {
    this.introLeft = this.intro;
    this.left = this.duration;
  }
}

/** Small rounding errors must not show an extra second or delay the end. */
const EPSILON = 1e-6;

function wholeSeconds(left: number): number {
  return Math.max(0, Math.ceil(left - EPSILON));
}

function countDown(left: number, dt: number): number {
  return left - dt < EPSILON ? 0 : left - dt;
}
