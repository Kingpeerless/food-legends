import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceProjectile,
  projectileHitsPlayer,
  projectileHitsEnemy,
  isProjectileOutOfBounds,
} from '../src/game/simulation/projectiles.ts';

test('projectile position and lifetime advance linearly with fixed-step time',()=>{
  const result=advanceProjectile({x:100,y:200,dx:300,dy:-120,ttl:1},1/60);
  assert.equal(result.x,105);
  assert.equal(result.y,198);
  assert.ok(Math.abs(result.ttl-(1-1/60))<1e-12);
  assert.equal(result.canCollide,true);
});

test('expired projectile still advances but is not collision eligible',()=>{
  const result=advanceProjectile({x:100,y:200,dx:300,dy:0,ttl:1/120},1/60);
  assert.equal(result.x,105);
  assert.equal(result.ttl,-1/120);
  assert.equal(result.canCollide,false);
});

test('player projectile hitbox preserves horizontal and vertical overlap checks',()=>{
  const projectile={x:120,y:450,radius:10};
  assert.equal(projectileHitsPlayer(projectile,{x:100,y:480}),true);
  assert.equal(projectileHitsPlayer(projectile,{x:100,y:480},false),false);
  assert.equal(projectileHitsPlayer({x:135,y:450,radius:10},{x:100,y:480}),false);
  assert.equal(projectileHitsPlayer({x:120,y:395,radius:10},{x:100,y:480}),false);
  assert.equal(projectileHitsPlayer({x:120,y:500,radius:10},{x:100,y:480}),false);
});

test('enemy projectile hitbox uses width, height and projectile radius',()=>{
  const projectile={x:510,y:350,radius:10};
  const enemy={x:500,y:400,width:80,height:170};
  assert.equal(projectileHitsEnemy(projectile,enemy),true);
  assert.equal(projectileHitsEnemy({x:591,y:350,radius:10},enemy),false);
  assert.equal(projectileHitsEnemy({x:510,y:220,radius:10},enemy),false);
  assert.equal(projectileHitsEnemy({x:510,y:410,radius:10},enemy),false);
});

test('piercing projectile skips an enemy it has already hit',()=>{
  const projectile={x:510,y:350,radius:10};
  const enemy={x:500,y:400,width:80,height:170};
  assert.equal(projectileHitsEnemy(projectile,enemy,true),false);
  assert.equal(projectileHitsEnemy(projectile,enemy,false),true);
});

test('world cleanup bounds preserve exact floor and ceiling thresholds',()=>{
  assert.equal(isProjectileOutOfBounds(545,520),false);
  assert.equal(isProjectileOutOfBounds(545.01,520),true);
  assert.equal(isProjectileOutOfBounds(75,520),false);
  assert.equal(isProjectileOutOfBounds(74.99,520),true);
});
