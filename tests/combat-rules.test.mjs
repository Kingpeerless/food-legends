import test from 'node:test';
import assert from 'node:assert/strict';
import { bossDamage, enemyHealth, receivedDamage } from '../src/game/simulation/combatRules.ts';

const context = (overrides = {}) => ({
    isBoss: true,
    isMiniBoss: false,
    difficulty: 'normal',
    recovery: 0,
    ...overrides,
});

test('enemy health uses rounded difficulty scaling', () => {
    assert.equal(enemyHealth(101, 1.25), 126);
    assert.equal(enemyHealth(100, 0.5), 50);
});

test('guarded main boss reduces ordinary hits by the existing 55 percent rule', () => {
    assert.equal(bossDamage(20, context()), 11);
    assert.equal(bossDamage(1, context()), 1);
});

test('story, mini-boss, recovery, and heavy hits bypass main-boss guard', () => {
    assert.equal(bossDamage(20, context({ difficulty: 'story' })), 20);
    assert.equal(bossDamage(20, context({ isMiniBoss: true })), 20);
    assert.equal(bossDamage(20, context({ recovery: 0.1 })), 20);
    assert.equal(bossDamage(70, context()), 70);
});

test('non-boss damage is unchanged', () => {
    assert.equal(bossDamage(20, context({ isBoss: false })), 20);
});

test('incoming damage rounds and never falls below one', () => {
    assert.equal(receivedDamage(2.4, 1.5), 4);
    assert.equal(receivedDamage(0, 1), 1);
});
