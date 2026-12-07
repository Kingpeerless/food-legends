/**
 * Fixed-timestep accumulator shared by the browser scene and the future
 * browser-independent replay validator.
 *
 * A long browser frame contributes at most 250 ms. At most eight simulation
 * ticks run in one render frame; any remaining whole ticks stay queued and
 * are processed on subsequent frames.
 */
export const FIXED_STEP_SECONDS = 1 / 60;
export const MAX_FRAME_DELTA_SECONDS = 0.25;
export const MAX_STEPS_PER_FRAME = 8;

const STEP_EPSILON = 1e-10;

export class FixedStepAccumulator {
    private accumulatedSeconds = 0;

    get pendingSeconds(): number {
        return this.accumulatedSeconds;
    }

    get pendingSteps(): number {
        return Math.floor((this.accumulatedSeconds + STEP_EPSILON) / FIXED_STEP_SECONDS);
    }

    reset(): void {
        this.accumulatedSeconds = 0;
    }

    advance(frameDeltaSeconds: number, update: (dt: number) => void): number {
        if (Number.isFinite(frameDeltaSeconds) && frameDeltaSeconds > 0) {
            this.accumulatedSeconds += Math.min(frameDeltaSeconds, MAX_FRAME_DELTA_SECONDS);
        }

        let steps = 0;
        while (
            this.accumulatedSeconds + STEP_EPSILON >= FIXED_STEP_SECONDS
            && steps < MAX_STEPS_PER_FRAME
        ) {
            this.accumulatedSeconds = Math.max(
                0,
                this.accumulatedSeconds - FIXED_STEP_SECONDS,
            );
            update(FIXED_STEP_SECONDS);
            steps += 1;
        }

        return steps;
    }
}
