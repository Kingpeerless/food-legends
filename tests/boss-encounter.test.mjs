import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOSS_ENCOUNTER_MAX_TICKS,
  BOSS_ENCOUNTER_REPLAY_VERSION,
  GIANT_BARBELL_CHALLENGE,
  GIANT_BARBELL_STARTING_HEALTH,
  simulateGiantBarbellEncounter,
} from '../src/game/simulation/bossEncounter.ts';

function replay(frames) {
  return {
    version: BOSS_ENCOUNTER_REPLAY_VERSION,
    challenge: GIANT_BARBELL_CHALLENGE,
    frames,
  };
}

function movingFireReplay(ticks) {
  return replay(Array.from({ length: ticks }, (_, tick) => ({
    move: tick % 240 < 120 ? 1 : -1,
    jump: tick % 96 < 5,
    fire: true,
  })));
}

test('Giant Barbell replay result is deterministic for identical input', () => {
  const candidate = movingFireReplay(3600);
  assert.deepEqual(
    simulateGiantBarbellEncounter(candidate),
    simulateGiantBarbellEncounter(candidate),
  );
});

test('a replay cannot forge a victory or override the canonical boss health', () => {
  const forged = {
    ...replay([{ move: 0, jump: false, fire: false }]),
    outcome: { won: true, bossHealth: 0, playerHealth: 1000000 },
    bossHealth: 0,
  };
  const result = simulateGiantBarbellEncounter(forged);
  assert.equal(result.status, 'invalid');
  assert.equal(result.reason, 'invalid_replay_shape');
  assert.equal(result.bossHealth, 770);
  assert.equal(result.playerHealth, 100);
});

test('replay inputs are strictly validated and bounded', () => {
  assert.equal(simulateGiantBarbellEncounter(replay([
    { move: 4, jump: false, fire: true },
  ])).status, 'invalid');
  assert.equal(simulateGiantBarbellEncounter(replay([
    { move: 0, jump: false, fire: true, bossHealth: 0 },
  ])).status, 'invalid');
  assert.equal(simulateGiantBarbellEncounter(replay([])).status, 'invalid');
  assert.equal(simulateGiantBarbellEncounter({ ...replay([{ move: 0, jump: false, fire: false }]), version: 2 }).status, 'invalid');
  assert.equal(simulateGiantBarbellEncounter(replay(
    Array.from({ length: BOSS_ENCOUNTER_MAX_TICKS + 1 }, () => ({
      move: 0, jump: false, fire: false,
    })),
  )).status, 'invalid');
});

test('replay v1 uses the fixed authoritative starting health for no-damage derivation', () => {
  assert.equal(GIANT_BARBELL_STARTING_HEALTH, 100);
});

test('an idle replay cannot claim a boss victory', () => {
  const result = simulateGiantBarbellEncounter(replay(
    Array.from({ length: 1200 }, () => ({ move: 0, jump: false, fire: false })),
  ));
  assert.notEqual(result.status, 'won');
  assert.equal(result.bossHealth, 770);
});


test('a valid input replay can defeat the boss without a submitted victory claim', () => {
  const result = simulateGiantBarbellEncounter(replay(
    Array.from({ length: 1400 }, (_, tick) => ({
      move: tick % 240 < 120 ? 1 : -1,
      jump: tick % 90 < 7,
      fire: true,
    })),
  ));
  assert.equal(result.status, 'won');
  assert.equal(result.reason, 'boss_defeated');
  assert.ok(result.playerHealth > 0);
  assert.equal(result.phase, 2);
});
