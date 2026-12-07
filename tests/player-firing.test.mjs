import test from 'node:test';
import assert from 'node:assert/strict';
import { fireDelay, reachBonus, weapons } from '../src/game/arsenal.ts';
import { resolvePlayerFiring } from '../src/game/simulation/playerFiring.ts';

const base = {
  x: 100,
  y: 520,
  facing: 1,
  floor: 520,
  hero: 'burger',
  weapon: 'standard',
  arsenal: { power: 0, speed: 0, range: 0 },
  manual: false,
  aim: null,
  frenzy: false,
  rapid: false,
  doubleDamage: false,
  targets: [{ x: 360, y: 520, height: 172, isBoss: true }],
};

test('standard auto-fire aims at the boss and spawns the existing straight projectile', () => {
  const result = resolvePlayerFiring(base);
  assert.equal(result.weapon, 'standard');
  assert.equal(result.facing, 1);
  assert.equal(result.aimSlope, -36 / 260);
  assert.equal(result.directTargetIndex, null);
  assert.equal(result.projectiles.length, 1);
  const slope = -36 / 260;
  const speed = 750 / Math.hypot(1, slope);
  assert.deepEqual(result.projectiles[0], {
    x: 158, y: 480, dx: speed, dy: slope * speed, damage: 10,
    radius: 10, weapon: 'standard', lifetime: 1.4,
  });
  assert.equal(result.cooldown, 0.21);
});

test('manual mouse aim changes facing and preserves the slope clamp', () => {
  const result = resolvePlayerFiring({
    ...base,
    manual: true,
    aim: { x: 50, y: 1000 },
  });
  assert.equal(result.facing, -1);
  assert.equal(result.aimSlope, 2.5);
  assert.equal(result.projectiles[0].dx < 0, true);
  assert.equal(result.projectiles[0].dy > 0, true);
});

test('close standard and launcher shots resolve immediately instead of spawning a projectile', () => {
  for (const weapon of ['standard', 'launcher']) {
    const result = resolvePlayerFiring({
      ...base,
      weapon,
      targets: [{ x: 130, y: 520, height: 172, isBoss: true }],
    });
    assert.equal(result.directTargetIndex, 0);
    assert.equal(result.projectiles.length, 0);
  }
});

test('spread shots bypass the immediate-hit shortcut and emit three projectiles', () => {
  const result = resolvePlayerFiring({
    ...base,
    weapon: 'spread',
    targets: [{ x: 130, y: 520, height: 172, isBoss: true }],
  });
  assert.equal(result.directTargetIndex, null);
  assert.equal(result.projectiles.length, 3);
  assert.deepEqual(result.projectiles.map((shot) => shot.radius), [6, 6, 6]);
  assert.equal(result.cooldown, 0.21 * weapons.spread.delay);
});

test('pizza firing uses its higher base damage and longer base cadence', () => {
  const result = resolvePlayerFiring({ ...base, hero: 'pizza' });
  assert.equal(result.damage, 13);
  assert.equal(result.projectiles[0].x, 119);
  assert.equal(result.cooldown, 0.34);
});

test('weapon upgrades and double damage are included in shot damage and projectile life', () => {
  const arsenal = { power: 2, speed: 1, range: 2 };
  const result = resolvePlayerFiring({
    ...base,
    arsenal,
    weapon: 'launcher',
    doubleDamage: true,
  });
  assert.equal(result.damage, 10 * 1.3 * 1.25 * 2);
  assert.equal(result.projectiles[0].lifetime, 1.4 * reachBonus(arsenal) * weapons.launcher.reach);
  assert.equal(result.cooldown, 0.21 * fireDelay(arsenal) * weapons.launcher.delay);
});

test('fries frenzy uses standard cadence plus the two additional spread projectiles', () => {
  const result = resolvePlayerFiring({ ...base, hero: 'fries', frenzy: true, weapon: 'launcher' });
  assert.equal(result.weapon, 'standard');
  assert.equal(result.damage, 5);
  assert.equal(result.cooldown, 0.075);
  assert.equal(result.projectiles.length, 3);
  assert.deepEqual(result.projectiles.slice(1).map((shot) => [shot.dx, shot.dy]), [
    [795, result.aimSlope * 750 - 145], [795, result.aimSlope * 750 + 145],
  ]);
});

test('manual ground fire without a mouse aim does not auto-target behind an elevated player', () => {
  const result = resolvePlayerFiring({
    ...base,
    y: 520,
    manual: true,
    aim: null,
    targets: [{ x: 50, y: 520, height: 172, isBoss: true }],
  });
  assert.equal(result.aimSlope, 0);
  assert.equal(result.facing, 1);
});
