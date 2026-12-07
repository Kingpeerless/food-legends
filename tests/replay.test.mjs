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
    const rec¶»§q«^