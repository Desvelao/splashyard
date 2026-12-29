import type { Reward, SoloStats } from '../net/accounts';
import { ApiError, callApi } from './callApi';

/** Seconds between two messages while playing. */
const BEAT = 30;

/**
 * Tells the server about a match on this computer, so that the time and the
 * result count. Everything is sent in order, one after the other. The match
 * itself never waits for the server.
 */
export class SoloReport {
  private match: string | null = null;
  private queue: Promise<unknown>;
  private sinceBeat = 0;
  private restarted = false;

  constructor(
    private readonly profile: string,
    private readonly onTime: (secondsLeft: number | null) => void,
    /** The match may not be played, or cannot be counted. Called once. */
    private readonly onRefused: (error: unknown) => void,
  ) {
    this.queue = this.start().catch((error: unknown) => this.refuse(error));
  }

  /** Call regularly while playing. */
  tick(dt: number): void {
    this.sinceBeat += dt;
    if (this.sinceBeat >= BEAT) this.beat(true);
  }

  pause(): void {
    this.beat(true);
  }

  resume(): void {
    this.beat(false);
  }

  /** Null if the result could not be saved. */
  async finish(stats: SoloStats): Promise<Reward | null> {
    let reward: Reward | null = null;
    this.send(async (match) => {
      const answer = await callApi('/solo/finish', { match, stats });
      reward = answer.reward;
      this.onTime(answer.secondsLeft);
    }, true);
    await this.queue;
    return reward;
  }

  private beat(playing: boolean): void {
    this.sinceBeat = 0;
    this.send(async (match) => this.onTime((await callApi('/solo/beat', { match, playing })).secondsLeft));
  }

  private async start(): Promise<void> {
    const { match, secondsLeft } = await callApi('/solo/start', { profile: this.profile });
    this.match = match;
    this.onTime(secondsLeft);
  }

  private send(work: (match: string) => Promise<void>, isLast = false): void {
    this.queue = this.queue
      .then(() => (this.match ? work(this.match) : undefined))
      .catch(async (error: unknown) => {
        const status = error instanceof ApiError ? error.status : 0;
        // Without an answer, or on trouble of the server, the next message may arrive.
        if (status !== 401 && status !== 404) return;
        // The server has forgotten the match, for example after a restart. Only once,
        // so that two tabs cannot take the match from each other again and again.
        if (status === 404 && !isLast && !this.restarted) {
          this.restarted = true;
          await this.start().catch((refusal: unknown) => this.refuse(refusal));
        } else this.refuse(error);
      });
  }

  private refuse(error: unknown): void {
    this.match = null;
    this.onRefused(error);
  }
}
