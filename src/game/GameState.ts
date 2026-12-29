export type GamePhase = 'menu' | 'playing' | 'paused' | 'results';

/** Current phase of the game, with change notifications. */
export class GameState {
  private current: GamePhase = 'menu';
  private readonly listeners: Array<(phase: GamePhase) => void> = [];

  get phase(): GamePhase {
    return this.current;
  }

  set(phase: GamePhase): void {
    if (phase === this.current) return;
    this.current = phase;
    for (const listener of this.listeners) listener(phase);
  }

  onChange(listener: (phase: GamePhase) => void): void {
    this.listeners.push(listener);
  }
}
