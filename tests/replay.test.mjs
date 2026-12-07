import assert from 'node:assert/strict';
import test from 'node:test';

import {
    applyReplayEventsForTick,
    createReplayInputState,
    MAX_REPLAY_EVENTS,
    ReplayRecorder,
    REPLAY_SIMULATION_VERSION,
    validateReplayShape,
} from '../src/game/simulation/replay.ts';

const config = {
    mode: 'campaign',
    chapterIndex: 0,
    hero: 'burger',
    difficulty: 'arcade',
    weapon: 'standard',
    arsenal: { power: 0, speed: 0, range: 0 },
    startingHealth: 100,
    initialAuto: false,
};

test('records tick-indexed controls, actions, auto state, aim, and clears', () => {
    const recorder = new ReplayRecorder('test-run-0001', config);
    recorder.recordControl(1, 'right', true, 'KeyD');
    recorder.recordControl(2, 'jump', true, 'Space');
    recorder.recordControl(3, 'jump', false, 'Space');
    recorder.recordAuto(3, true);
    recorder.recordAction(4, 'blast');
    recorder.recordAim(5, 120.25, 88.5);
    recorder.recordAim(5, 124, 91);
    recorder.recordClear(6);

    const replay = recorder.finish(8, 'boss_defeated');
    assert.equal(replay.status, 'completed');
    assert.equal(replay.endTick, 8);
    assert.equal(replay.events.length, 7);
    assert.deepEqual(replay.events[5], {
        tick: 5, sequence: 6, type: 'aim', x: 124, y: 91,
    });
    assert.equal(replay.events[6].type, 'clear');
    assert.equal(validateReplayShape(replay).valid, true);
});

test('allows independent simultaneous controls from multiple sources', () => {
    const recorder = new ReplayRecorder('test-run-0002', config);
    recorder.recordControl(1, 'left', true, 'KeyA');
    recorder.recordControl(1, 'right', true, 'touch14');
    recorder.recordControl(2, 'left', false, 'KeyA');

    const replay = recorder.finish(3, 'chapter_complete');
    assert.equal(replay.events.length, 3);
    assert.equal(validateReplayShape(replay).valid, true);
});

test('coalesces repeated aim movement within the same simulation tick', () => {
    const recorder = new ReplayRecorder('test-run-0003', config);
    recorder.recordAim(9, 1, 2);
    recorder.recordControl(9, 'fire', true, 'mouse');
    recorder.recordAim(9, 3, 4);
    const replay = recorder.finish(10, 'boss_defeated');

    assert.equal(replay.events.filter((event) => event.type === 'aim').length, 1);
    const aim = replay.events.find((event) => event.type === 'aim');
    assert.deepEqual({ x: aim.x, y: aim.y }, { x: 3, y: 4 });
    assert.equal(validateReplayShape(replay).valid, true);
});

test('marks losses and abandoned recordings as aborted', () => {
    const lost = new ReplayRecorder('test-run-0004', config).finish(2, 'player_lost');
    const abandoned = new ReplayRecorder('test-run-0005', config).finish(2, 'abandoned');

    assert.equal(lost.status, 'aborted');
    assert.equal(abandoned.status, 'aborted');
    assert.equal(validateReplayShape(lost).valid, true);
});

test('rejects malformed, out-of-order, and unsupported replay data', () => {
    const recorder = new ReplayRecorder('test-run-0006', config);
    recorder.recordControl(2, 'left', true, 'KeyA');
    recorder.recordControl(1, 'right', true, 'KeyD');
    const replay = recorder.finish(3, 'boss_defeated');

    assert.equal(validateReplayShape(replay).valid, false);
    const unsupported = { ...replay, simulationVersion: 'other' };
    assert.equal(validateReplayShape(unsupported).valid, false);
});

test('rejects invalid aim coordinates and over-range values', () => {
    const recorder = new ReplayRecorder('test-run-0007', config);
    assert.equal(recorder.recordAim(1, Number.NaN, 0), false);
    const malformed = {
        ...new ReplayRecorder('test-run-0008', config).finish(2, 'boss_defeated'),
        events: [{ tick: 1, sequence: 1, type: 'aim', x: 99_999, y: 0 }],
    };
    assert.equal(validateReplayShape(malformed).valid, false);
    assert.equal(MAX_REPLAY_EVENTS, 24_000);
    assert.equal(REPLAY_SIMULATION_VERSION, 'food-legends-fixed-60-v1');
});

test('pure replay input reducer applies one tick in recorded sequence order', () => {
    const initial = createReplayInputState(false);
    const recorder = new ReplayRecorder('test-run-0009', config);
    recorder.recordControl(1, 'right', true, 'KeyD');
    recorder.recordAim(1, 240, 80);
    recorder.recordAuto(1, true);
    recorder.recordAction(1, 'blast');
    const replay = recorder.finish(2, 'boss_defeated');

    const result = applyReplayEventsForTick(initial, replay.events);

    assert.equal(result.state.held.KeyD, 'right');
    assert.deepEqual(Object.keys(result.state.held), ['KeyD']);
    assert.deepEqual(result.state.aim, { x: 240, y: 80 });
    assert.equal(result.state.auto, true);
    assert.deepEqual(result.actions, ['blast']);

    const cleared = applyReplayEventsForTick(result.state, [{
        tick: 2, sequence: 5, type: 'clear',
    }]);
    assert.deepEqual(Object.keys(cleared.state.held), []);
    assert.equal(cleared.state.aim, null);
    assert.equal(cleared.state.auto, true);
});

test('pure replay input reducer rejects mixed-tick batches', () => {
    const initial = createReplayInputState(false);
    assert.throws(() => applyReplayEventsForTick(initial, [
        { tick: 1, sequence: 1, type: 'control', action: 'left', down: true, source: 'KeyA' },
        { tick: 2, sequence: 2, type: 'control', action: 'left', down: false, source: 'KeyA' },
    ]), RangeError);
});

test('marks a replay overflowed rather than silently dropping excess input', () => {
    const recorder = new ReplayRecorder('test-run-0010', config);
    for (let tick = 1; tick <= MAX_REPLAY_EVENTS; tick += 1) {
        assert.equal(recorder.recordAuto(tick, tick % 2 === 0), true);
    }

    assert.equal(recorder.recordAuto(MAX_REPLAY_EVENTS + 1, true), false);
    const replay = recorder.finish(MAX_REPLAY_EVENTS + 1, 'boss_defeated');
    assert.equal(replay.status, 'overflowed');
    assert.equal(validateReplayShape(replay).valid, false);
});

test('rejects replay status that conflicts with the client outcome hint', () => {
    const replay = new ReplayRecorder('test-run-0011', config).finish(2, 'player_lost');
    const tampered = { ...replay, status: 'completed' };
    assert.equal(validateReplayShape(tampered).valid, false);
});
