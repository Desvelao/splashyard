import { QUALITY_LEVELS, type QualityLevel } from './quality';

/** Pictures per second below which playing is no fun. */
const SLOW = 25;
/** Seconds that are measured at a time, and how many slow ones in a row are needed. */
const WINDOW = 8;
const SLOW_WINDOWS = 2;
/** Longer pauses come from the computer or a hidden window, not from the graphics. */
const LONGEST_FRAME = 1;

/** Notices that the game is slow, and suggests lower graphics. Changes nothing by itself. */
export class QualityWatch {
  private time = 0;
  private frames = 0;
  private slowWindows = 0;

  /** Call with every picture during a match. */
  frame(seconds: number): void {
    if (seconds > LONGEST_FRAME) return;
    this.time += seconds;
    this.frames++;
    if (this.time < WINDOW) return;
    this.slowWindows = this.frames / this.time < SLOW ? this.slowWindows + 1 : 0;
    this.time = this.frames = 0;
  }

  /** The next lower level if the game is slow, or null. */
  suggestion(current: QualityLevel): QualityLevel | null {
    if (this.slowWindows < SLOW_WINDOWS) return null;
    return QUALITY_LEVELS[QUALITY_LEVELS.indexOf(current) - 1] ?? null;
  }

  /** After a change, everything is measured again. */
  reset(): void {
    this.time = this.frames = this.slowWindows = 0;
  }
}
