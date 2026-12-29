import type { InputFrame, InputPacket } from '../src/net/protocol';

/** Input can catch up after a hiccup of at most this many steps. */
const MAX_CREDIT = 30;
/** Most frames used in one simulation step while catching up. */
const MAX_PER_STEP = 3;
/** Frames that may wait beyond what the credit covers, for packets that arrive in bunches. */
const SLACK = 6;

/**
 * Hands out the input of one player at the speed of the server's clock. One
 * step of the simulation pays for one frame of input, so sending more input
 * does not make anybody faster.
 */
export class InputQueue {
  private readonly waiting: Array<{ frame: InputFrame; number: number }> = [];
  private credit = 0;
  private last = -1;
  private next = 0;

  /** Number of the last frame that was used, or given up. */
  get lastFrame(): number {
    return this.last;
  }

  /** Number that the next new frame should have. */
  get nextFrame(): number {
    return this.next;
  }

  add({ first, frames }: InputPacket): void {
    // Frames that are already known are skipped. After a gap, the count goes on from there.
    const known = Math.max(0, this.next - first);
    this.next = Math.max(this.next, first);
    for (const frame of frames.slice(known)) this.waiting.push({ frame, number: this.next++ });
    // More than can ever be caught up would delay everything from now on, so the oldest go.
    const excess = this.waiting.length - (this.credit + SLACK);
    if (excess > 0) this.last = this.waiting.splice(0, excess).at(-1)!.number;
  }

  /** The frames for one simulation step, usually one. */
  take(): Array<{ frame: InputFrame; number: number }> {
    this.credit = Math.min(MAX_CREDIT, this.credit + 1);
    const taken = this.waiting.splice(0, Math.min(this.credit, MAX_PER_STEP));
    this.credit -= taken.length;
    this.last = taken.at(-1)?.number ?? this.last;
    return taken;
  }

  /** Throws away input that arrived when nobody could move. */
  clear(): void {
    this.waiting.length = 0;
    this.last = this.next - 1;
  }
}
