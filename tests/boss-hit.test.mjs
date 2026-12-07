import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveBossHit } from '../src/game/simulation/bossHit.ts';

const base = {
  source: { type: 'projectile', projectile: { x: 510, y: 350, radius: 10 } },
  target: { x: 500, y: 400, width: 83, height: 172 },
  health: 100,
  damage: 20,
  isMiniBoss: false,
  difficulty: 'arcade',
  recovery: 0,
  phase: 1,
  phaseTransitionThreshold: 50,
};

test('boss projectile collision and guarded damage are resolved together', () => {
  const result = resolveBossHit(base);
  assert.equal(result.collided, true);
  assert.equal(result.hit.appliedDamage, 11);
  assert.equal(result.hit.health, 89);
  assert.equal(result.hit.guarded, true);
});

test('a projectile outside the boss hitbox cannot change boss health', () => {
  const result = resolveBossHit({
    ...base,
    source: { type: 'projectile', projectile: { x: 700, y: 350, radius: 10 } },
  });
  assert.deepEqual(result, { collided: false, hit: null });
});

test('a piercing projectile cannot hit the same boss twice', () => {
  const result = resolveBossHit({ ...base, source: { ...base.source, alreadyHit: true } });
  assert.deepEqual(result, { collided: false, hit: null });
});

test('direct attacks bypass projectile geometry but use the same boss phase transition', () => {
  const result = resolveBossHit({
    ...base,
    source: { type: 'direct' },
    health: 60,
    damage: 15,
    recovery: 1,
  });
  assert.equal(result.collided, true);
  assert.equal(result.hit.health, 45);
  assert.equal(result.hit.phase, 2);
  assert.equal(result.hit.phaseChanged, true);
});

test('mini-boss impacts keep their existing full-damage behaviour', () => {
  const result = resolveBossHit({ ...base, isMiniBoss: true });
  assert.equal(result.hit.appliedDamage, 20);
  assert.equal(result.hit.health, 80);
});
