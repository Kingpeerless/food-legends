import assert from 'node:assert/strict';
import test from 'node:test';

import {
    FIXED_STEP_SECONDS,
    FixedStepAccumulator,
    MAX_STEPS_PER_FRAME,
} from '../src/game/simulation/fixedStep.ts';

test('equivalent elapsed-time partitions produce the same fixed ticks', () => {
    const coarse = new FixedStepAccumulator();
    const fine = new FixedStepAccumulator();
    let coarseTicks = 0;
    let fineTicks = 0;

    coarse.advance(1 / 30, () => { coarseTicks += 1; });
    coarse.advance(1 / 30, () => { coarseTicks += 1; });

    for (let index = 0; index < 4; index += 1) {
        fine.advance(1 / 60, () => { fineTicks += 1; });
    }

    assert.equal(coarseTicks, 4);
    assert.equal(fineTicks, coarseTicks);
    assert.ok(coarse.pendingSeconds < 1e-9);
    assert.ok(fine.pendingSeconds < 1e-9);
});

test('limits work per frame and preserves remaining whole ticks', () => {
    const clock = new FixedStepAccumulator();
    const seenDeltas = [];
    const firstFrameSteps = clock.advance(0.25, (dt) => seenDeltas.push(dt));

    assert.equal(firstFrameSteps, MAX_STEPS_PER_FRAME);
    assert.equal(seenDeltas.length, MAX_STEPS_PER_FRAME);
    assert.ok(seenDeltas.every((dt) => dt === FIXED_STEP_SECONDS));
    assert.equal(clock.pendingSteps, 7);

    const nextFrameSteps = clock.advance(0, (dt) => seenDeltas.push(dt));
    assert.equal(nextFrameSteps, 7);
    assert.equal(seenDeltas.length, 15);
    assert.equal(clock.pendingSteps, 0);
});

test('ignores negative and non-finite frame deltas', () => {
    const clock = new FixedStepAccumulator();
    let ticks = 0;

    for (const delta of [-1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        assert.equal(clock.advance(delta, () => { ticks += 1; }), 0);
    }

    assert.equal(ticks, 0);
    assert.equal(clock.pendingSeconds, 0);
});

test('reset clears queued simulation time', () => {
    const clock = new FixedStepAccumulator();
    clock.advance(0.25, () => {});
    assert.equal(clock.pendingSteps, 7);

    clock.reset();

    assert.equal(clock.pendingSeconds, 0);
    assert.equal(clock.pendingSteps, 0);
    assert.equal(clock.advance(0, () => assert.fail('reset must leave no queued tick')), 0);
});

test('clamps an unusually large browser delta to 250 ms', () => {
    const clock = new FixedStepAccumulator();
    let ticks = 0;
    const steps = clock.advance(10, () => { ticks += 1; });

    assert.equal(steps, MAX_STEPS_PER_FRAME);
    assert.equal(ticks, MAX_STEPS_PER_FRAME);
    assert.equal(clock.pendingSteps, 7);
});
