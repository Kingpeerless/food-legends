import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceBossDash, advanceBossPursuit } from '../src/game/simulation/bossMovement.ts';

const dt=1/60;

test('boss holds position when inside its preferred range',()=>{
  const result=advanceBossPursuit({bossX:500,playerX:800,speed:72,deltaSeconds:dt,preferredRange:350,backoffDistance:150});
  assert.equal(result.distance,300);
  assert.equal(result.face,1);
  assert.equal(result.x,500);
});

test('boss advances toward the player when just beyond preferred range',()=>{
  const result=advanceBossPursuit({bossX:500,playerX:900,speed:72,deltaSeconds:dt,preferredRange:350,backoffDistance:150});
  assert.equal(result.distance,400);
  assert.equal(result.face,1);
  assert.equal(result.x,501.2);
});

test('boss backs away when player is inside the minimum spacing',()=>{
  const result=advanceBossPursuit({bossX:500,playerX:600,speed:72,deltaSeconds:dt,preferredRange:350,backoffDistance:150});
  assert.equal(result.distance,100);
  assert.equal(result.face,1);
  assert.ok(Math.abs(result.x-499.232)<1e-10);
});

test('boss does not move inside the preferred spacing band but still faces the player',()=>{
  const toward=advanceBossPursuit({bossX:500,playerX:700,speed:72,deltaSeconds:dt,preferredRange:350,backoffDistance:150});
  const away=advanceBossPursuit({bossX:500,playerX:300,speed:72,deltaSeconds:dt,preferredRange:350,backoffDistance:150});
  assert.equal(toward.x,500);
  assert.equal(toward.face,1);
  assert.equal(away.x,500);
  assert.equal(away.face,-1);
});

test('boss charge advances at its configured speed and can damage on contact',()=>{
  const result=advanceBossDash({
    x:500,dash:.5,face:1,deltaSeconds:dt,speed:640,
    playerX:512,playerY:480,floor:520,contactRange:104,contactDamage:25,
  });
  assert.ok(Math.abs(result.x-(500+640/60))<1e-10);
  assert.ok(Math.abs(result.dash-(.5-dt))<1e-10);
  assert.equal(result.finished,false);
  assert.equal(result.contactDamage,25);
});

test('mini-boss charge uses caller-provided speed and damage values',()=>{
  const result=advanceBossDash({
    x:500,dash:.01,face:-1,deltaSeconds:dt,speed:510,
    playerX:492,playerY:480,floor:520,contactRange:104,contactDamage:17,
  });
  assert.ok(Math.abs(result.x-(500-510/60))<1e-10);
  assert.equal(result.finished,true);
  assert.equal(result.contactDamage,17);
});

test('boss charge reports no contact damage outside the original vertical or horizontal bounds',()=>{
  const above=advanceBossDash({x:500,dash:.4,face:1,deltaSeconds:dt,speed:640,playerX:512,playerY:440,floor:520,contactRange:104,contactDamage:25});
  const beyond=advanceBossDash({x:500,dash:.4,face:1,deltaSeconds:dt,speed:640,playerX:700,playerY:480,floor:520,contactRange:104,contactDamage:25});
  assert.equal(above.contactDamage,0);
  assert.equal(beyond.contactDamage,0);
});

test('dash completion is reported after subtracting the current tick but movement still occurs',()=>{
  const result=advanceBossDash({x:500,dash:.005,face:1,deltaSeconds:dt,speed:640,playerX:900,playerY:400,floor:520,contactRange:104,contactDamage:25});
  assert.equal(result.finished,true);
  assert.ok(result.x>500);
  assert.ok(result.dash<0);
});
