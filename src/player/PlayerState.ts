export type MovementState = 'idle' | 'walking' | 'running' | 'jumping' | 'falling';

const STILL_SPEED = 0.2;

export function movementState(
  grounded: boolean,
  verticalSpeed: number,
  horizontalSpeed: number,
  running: boolean,
): MovementState {
  if (!grounded) return verticalSpeed > 0 ? 'jumping' : 'falling';
  if (horizontalSpeed < STILL_SPEED) return 'idle';
  return running ? 'running' : 'walking';
}
