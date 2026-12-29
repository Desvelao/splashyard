export const STEP = 1 / 60;
/** Longest frame that is simulated; after a stall the game slows instead of jumping ahead. */
const MAX_FRAME = 0.1;

/** Turns variable frame times into fixed simulation steps. */
export class GameLoop {
  private accumulated = 0;

  constructor(private readonly step: (dt: number) => void) {}

  /** Returns how far (0 to 1) the frame is between the last two steps. */
  advance(frameTime: number): number {
    this.accumulated += Math.min(frameTime, MAX_FRAME);
    while (this.accumulated >= STEP) {
      this.step(STEP);
      this.accumulated -= STEP;
    }
    return this.accumulated / STEP;
  }
}
