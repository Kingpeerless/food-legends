import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveEnemyHit } from '../src/game/simulation/combat.ts';

const base = {
  health: 100,
  damage: 20,
  isBoss: true,
  isMiniBoss: false,
  difficulty: 'normal',
  recovery: 0,
  phase: 1,
  phaseTransitionThreshold: 50,
};

test('guarded boss damage is deterministic outside recovery', () => {
  const first = resolveEnemyHit(base);
  const second = resolveEnemyHit(base);
  assert.deepEqual(first, second);
  assert.equal(first.appliedDamage, 11);
  assert.equal(first.health, 89);
  assert.equal(first.guarded, true);
});

test('boss recovery permits full damage and phase transition', () => {
  const hit = resolveEnemyHit({ ...base, health: 60, recovery: 1, damage: 15 });
  assert.equal(hit.appliedDamage, 15);
  assert.equal(hit.health, 45);
  assert.equal(hit.phase, 2);
  assert.equal(hit.phaseChanged, true);
});

test('phase transition is not triggered by lethal damage', () => {
  const hit = resolveEnemyHit({ ...base, health: 10, recovery: 1, damage: 20 });
  assert.equal(hit.defeated, true);
  assert.equal(hit.phaseChanged, false);
  assert.equal(hit.phase, 1);
});

test('mini-bosses and non-boss enemies never change main-boss phase', () => {
  for (const overrides of [{ isMiniBoss: true }, { isBoss: false }]) {
    const hit = resolveEnemyHit({ ...base, health: 60, recovery: 1, damage: 15, ...overrides });
    assert.equal(hit.phaseChanged, false);
    assert.equal(hit.phase, 1);
  }
});
