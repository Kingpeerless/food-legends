export interface HorizontalMotionInput {
  x: number;
  velocity: number;
  direction: number;
  grounded: boolean;
  deltaSeconds: number;
  groundSpeed: number;
  airSpeed: number;
  minX: number;
  maxX: number;
}
export interface HorizontalMotionState { x: number; velocity: number }
/** Shared horizontal acceleration and position clamp used by the game loop. */
export function advancePlayerHorizontal(input: HorizontalMotionInput): HorizontalMotionState {
  const targetVelocity = input.direction * (input.grounded ? input.groundSpeed : input.airSpeed);
  const acceleration = input.direction !== 0 ? 18 : 24;
  const velocity = input.velocity
    + (targetVelocity - input.velocity) * Math.min(1, input.deltaSeconds * acceleration);
  const x = Math.max(input.minX, Math.min(input.maxX, input.x + velocity * input.deltaSeconds));
  return { x, velocity };
}
export interface PlayerJumpState { jumpBuffer: number; grounded: boolean; coyote: number; airJump: boolean }
export interface PlayerJumpResult extends PlayerJumpState { jumped: boolean; second: boolean; velocity: number }
/** Resolves buffered ground/coyote jumps and the single mid-air double jump. */
export function resolvePlayerJump(state: PlayerJumpState, deltaSeconds: number, canClimb: boolean): PlayerJumpResult {
  const canJump = state.grounded || state.coyote > 0 || state.airJump;
  if (state.jumpBuffer <= 0 || !canJump) {
    return { ...state, jumpBuffer: state.jumpBuffer - deltaSeconds,
      coyote: Math.max(0, state.coyote - deltaSeconds), jumped: false, second: false, velocity: 0 };
  }
  const second = !state.grounded && state.coyote <= 0;
  return { jumpBuffer: -deltaSeconds, grounded: false, coyote: 0,
    airJump: second ? false : state.airJump, jumped: true, second,
    velocity: second ? -585 : canClimb ? -655 : -510 };
}
export interface VerticalMotionState { previousY: number; y: number; velocity: number }
/** Semi-implicit Euler gravity step; surface/floor collision stays in the scene. */
export function advancePlayerGravity(y: number, velocity: number, deltaSeconds: number): VerticalMotionState {
  const nextVelocity = velocity + 1360 * deltaSeconds;
  return { previousY: y, y: y + nextVelocity * deltaSeconds, velocity: nextVelocity };
}
