import test from 'node:test';
import assert from 'node:assert/strict';
import { bossTiming } from '../src/game/bossTiming.ts';
import { prepareBossAttack, resolveBossAttack, resolveBossDashRecovery } from '../src/game/simulation/bossCombat.ts';

const dtFixture={
  difficulty:'normal',
  phase:1,
  miniboss:false,
  bossX:500,
  bossY:360,
  face:-1,
  playerX:700,
  playerY:410,
  playerVelocity:120,
  arenaLeft:100,
  arenaRight:1000,
  floor:520,
};
const attacks=['shockwave','plates','charge','falling','belt','pincer','sludge','spray'];

function preparation(kind,overrides={}){
  const config={...dtFixture,...overrides};
  const cycle=config.attacks??attacks;
  const pattern=cycle.indexOf(kind);
  return prepareBossAttack({...config,attacks:cycle,pattern});
}
function resolution(kind,overrides={}){
  const config={...dtFixture,...overrides};
  const cycle=config.attacks??attacks;
  const pattern=cycle.indexOf(kind);
  const prepared=prepareBossAttack({...config,attacks:cycle,pattern});
  return resolveBossAttack({
    attack:prepared.attack,pattern,attacks:cycle,difficulty:config.difficulty,phase:config.phase,miniboss:config.miniboss,
    bossX:config.bossX,bossY:config.bossY,face:config.face,floor:config.floor,
    arenaLeft:config.arenaLeft,arenaRight:config.arenaRight,plateMarks:prepared.plateMarks,aimSlope:prepared.aimSlope,
  });
}

test('attack preparation selects the configured pattern and original difficulty timing',()=>{
  for(const kind of attacks){
    const prepared=preparation(kind);
    const timing=bossTiming(kind,'normal',1);
    assert.equal(prepared.attack,kind);
    assert.equal(prepared.warning,timing.warning);
    assert.equal(prepared.recovery,timing.recovery);
    assert.equal(prepared.gap,timing.gap);
  }
});

test('spray preparation computes the same lead-adjusted slope and clamps it',()=>{
  const prepared=preparation('spray');
  const target=700+120*.24;
  const muzzle=500-60;
  const expected=Math.max(-.56,Math.min(.48,(410-42-(360-71))/Math.max(65,Math.abs(target-muzzle))));
  assert.ok(Math.abs(prepared.aimSlope-expected)<1e-12);
  assert.ok(prepared.aimSlope>=-.56&&prepared.aimSlope<=.48);
});

test('falling and sludge attacks place three marks around the lead-adjusted target',()=>{
  for(const kind of ['falling','sludge']){
    const prepared=preparation(kind);
    const target=700+120*.24;
    assert.deepEqual(prepared.plateMarks,[target-102,target,target+102]);
  }
});

test('phase two main boss adds a fourth mark except in story mode',()=>{
  const normal=preparation('falling',{phase:2});
  const story=preparation('falling',{phase:2,difficulty:'story',story:true});
  const mini=preparation('falling',{phase:2,miniboss:true});
  assert.equal(normal.plateMarks.length,4);
  assert.equal(story.plateMarks.length,3);
  assert.equal(mini.plateMarks.length,3);
});

test('shockwave resolves its two existing projectile descriptors',()=>{
  const result=resolution('shockwave');
  assert.deepEqual(result.projectiles,[
    {x:436,y:507,dx:-435,dy:0,damage:19,radius:20},
    {x:543,y:507,dx:360,dy:0,damage:16,radius:15},
  ]);
});

test('plates, belt and pincer produce their established spawn patterns',()=>{
  assert.equal(resolution('plates').projectiles.length,3);
  assert.equal(resolution('belt').projectiles.length,2);
  assert.deepEqual(resolution('pincer').projectiles,[
    {x:114,y:510,dx:420,dy:0,damage:19,radius:19},
    {x:986,y:510,dx:-420,dy:0,damage:19,radius:19},
  ]);
});

test('spray produces five lead-aimed projectiles',()=>{
  const result=resolution('spray');
  assert.equal(result.projectiles.length,5);
  assert.equal(result.projectiles[0].dx,-340);
  assert.equal(result.projectiles[2].dy,340*preparation('spray').aimSlope);
  assert.equal(result.projectiles[4].dy,340*preparation('spray').aimSlope+114);
});

test('sludge and falling spawn projectiles at the prepared hazard lanes',()=>{
  assert.deepEqual(resolution('sludge').projectiles.map(p=>[p.x,p.y,p.dx,p.dy,p.damage,p.radius]),[
    [626.8,520,0,-355,17,21],[728.8,520,0,-355,17,21],[830.8,520,0,-355,17,21],
  ]);
  assert.deepEqual(resolution('falling').projectiles.map(p=>[p.x,p.y,p.dx,p.dy,p.damage,p.radius]),[
    [626.8,220,0,390,17,19],[728.8,220,0,390,17,19],[830.8,220,0,390,17,19],
  ]);
});

test('charge retains its special dash and recovery rules',()=>{
  const main=resolution('charge');
  const mini=resolution('charge',{miniboss:true});
  assert.equal(main.dashSeconds,.88);
  assert.equal(mini.dashSeconds,.73);
  assert.equal(main.recovery,0);
  assert.equal(main.wait,bossTiming('charge','normal',1).recovery+bossTiming('charge','normal',1).gap);
});

test('main boss reserves its final attack until phase two while miniboss cycles all moves',()=>{
  const main=resolveBossAttack({
    attack:'charge',pattern:2,attacks:['shockwave','plates','charge','falling'],difficulty:'normal',phase:1,miniboss:false,
    bossX:500,bossY:360,face:1,floor:520,arenaLeft:100,arenaRight:1000,plateMarks:[],aimSlope:0,
  });
  const phaseTwo=resolveBossAttack({
    attack:'charge',pattern:2,attacks:['shockwave','plates','charge','falling'],difficulty:'normal',phase:2,miniboss:false,
    bossX:500,bossY:360,face:1,floor:520,arenaLeft:100,arenaRight:1000,plateMarks:[],aimSlope:0,
  });
  const mini=resolveBossAttack({
    attack:'charge',pattern:2,attacks:['shockwave','plates','charge','falling'],difficulty:'normal',phase:1,miniboss:true,
    bossX:500,bossY:360,face:1,floor:520,arenaLeft:100,arenaRight:1000,plateMarks:[],aimSlope:0,
  });
  assert.equal(main.nextPattern,0);
  assert.equal(phaseTwo.nextPattern,3);
  assert.equal(mini.nextPattern,3);
});

test('attack resolution rejects a pattern that does not match the announcement',()=>{
  assert.throws(()=>resolveBossAttack({
    attack:'charge',pattern:0,attacks:['shockwave','plates'],difficulty:'normal',phase:1,miniboss:false,
    bossX:0,bossY:0,face:1,floor:520,arenaLeft:0,arenaRight:1000,plateMarks:[],aimSlope:0,
  }),/does not match/);
});

test('boss charge completion uses the same phase and difficulty recovery window',()=>{
  for(const difficulty of ['story','normal','hard']){
    for(const phase of [1,2]){
      const result=resolveBossDashRecovery(difficulty,phase);
      const timing=bossTiming('charge',difficulty,phase);
      assert.equal(result.recovery,timing.recovery);
      assert.equal(result.wait,timing.recovery+timing.gap);
    }
  }
});
