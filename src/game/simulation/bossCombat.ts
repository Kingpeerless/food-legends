import type { Attack } from '../campaign.ts';
import { bossTiming } from '../bossTiming.ts';
import type { Difficulty } from '../options.ts';

const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));

export interface BossDashRecovery {
  recovery:number;
  wait:number;
}

/** Resolve the recovery window after a boss charge finishes moving. */
export function resolveBossDashRecovery(difficulty:Difficulty,phase:number):BossDashRecovery {
  const timing=bossTiming('charge',difficulty,phase);
  return {recovery:timing.recovery,wait:timing.recovery+timing.gap};
}

export interface PrepareBossAttackInput {
  attacks: readonly Attack[];
  pattern: number;
  difficulty: Difficulty;
  phase: number;
  miniboss: boolean;
  story: boolean;
  bossX: number;
  bossY: number;
  face: number;
  playerX: number;
  playerY: number;
  playerVelocity: number;
  arenaLeft: number;
  arenaRight: number;
}

export interface BossAttackPreparation {
  attack: Attack;
  warning: number;
  recovery: number;
  gap: number;
  aimSlope: number;
  plateMarks: number[];
}

/** Resolve the attack telegraph from encounter state without touching Pixi or game state. */
export function prepareBossAttack(input: PrepareBossAttackInput): BossAttackPreparation {
  const kind=input.attacks[input.pattern];
  if (!kind) throw new RangeError('Boss attack pattern is outside the configured attack cycle');

  const timing=bossTiming(kind,input.difficulty,input.phase);
  const lead=clamp(input.playerVelocity*.24,-78,78);
  let aimSlope=0;
  if(kind==='spray'){
    const target=input.playerX+lead;
    const muzzle=input.bossX+input.face*60;
    aimSlope=clamp(
      (input.playerY-42-(input.bossY-71))/Math.max(65,Math.abs(target-muzzle)),
      -.56,
      .48,
    );
  }

  let plateMarks:number[]=[];
  if(kind==='falling'||kind==='sludge'){
    const targetX=clamp(input.playerX+input.playerVelocity*.24,input.arenaLeft+124,input.arenaRight-124);
    plateMarks=[targetX-102,targetX,targetX+102];
    if(!input.miniboss&&input.phase===2&&!input.story){
      plateMarks.push(clamp(targetX+(input.playerVelocity>=0?1:-1)*202,input.arenaLeft+20,input.arenaRight-20));
    }
  }

  return {
    attack:kind,
    warning:timing.warning,
    recovery:timing.recovery,
    gap:timing.gap,
    aimSlope,
    plateMarks,
  };
}

export interface BossProjectileSpawn {
  x:number;
  y:number;
  dx:number;
  dy:number;
  damage:number;
  radius:number;
}

export interface ResolveBossAttackInput {
  attack:Attack;
  pattern:number;
  attacks:readonly Attack[];
  difficulty:Difficulty;
  phase:number;
  miniboss:boolean;
  bossX:number;
  bossY:number;
  face:number;
  floor:number;
  arenaLeft:number;
  arenaRight:number;
  plateMarks:readonly number[];
  aimSlope:number;
}

export interface BossAttackResolution {
  projectiles:BossProjectileSpawn[];
  dashSeconds:number;
  nextPattern:number;
  recovery:number;
  wait:number;
}

/** Convert an announced boss move into deterministic projectile spawns and next state. */
export function resolveBossAttack(input:ResolveBossAttackInput):BossAttackResolution {
  if(!input.attacks.length||!Number.isInteger(input.pattern)||input.pattern<0||input.pattern>=input.attacks.length){
    throw new RangeError('Boss attack pattern is outside the configured attack cycle');
  }
  if(input.attacks[input.pattern]!==input.attack){
    throw new RangeError('Boss attack does not match the announced pattern');
  }

  const projectiles:BossProjectileSpawn[]=[];
  const spawn=(x:number,y:number,dx:number,dy:number,damage:number,radius:number)=>{
    projectiles.push({x,y,dx,dy,damage,radius});
  };

  switch(input.attack){
    case 'shockwave':
      spawn(input.bossX+input.face*64,input.floor-13,input.face*435,0,19,20);
      spawn(input.bossX-input.face*43,input.floor-13,-input.face*360,0,16,15);
      break;
    case 'plates':
      for(let j=0;j<3;j++)spawn(input.bossX+input.face*63,input.bossY-48-j*36,input.face*(310+j*28),0,15,12);
      break;
    case 'charge':
      break;
    case 'belt':
      for(let j=0;j<2;j++)spawn(input.bossX+input.face*(68-j*72),input.floor-12,input.face*465,0,15,16);
      break;
    case 'pincer':
      spawn(input.arenaLeft+14,input.floor-10,420,0,19,19);
      spawn(input.arenaRight-14,input.floor-10,-420,0,19,19);
      break;
    case 'spray':
      for(let j=-2;j<=2;j++)spawn(input.bossX+input.face*60,input.bossY-71,input.face*340,340*input.aimSlope+j*57,14,12);
      break;
    case 'sludge':
      for(const x of input.plateMarks)spawn(x,input.floor,0,-355,17,21);
      break;
    case 'falling':
      for(const x of input.plateMarks)spawn(x,220,0,390,17,19);
      break;
  }

  const timing=bossTiming(input.attack,input.difficulty,input.phase);
  const cycleLength=input.attacks.length-((input.miniboss||input.phase===2)?0:1);
  if(cycleLength<1)throw new RangeError('Boss attack cycle must contain an attack in this phase');

  return {
    projectiles,
    dashSeconds:input.attack==='charge'?(input.miniboss?.73:.88):0,
    nextPattern:(input.pattern+1)%cycleLength,
    recovery:input.attack==='charge'?0:timing.recovery,
    wait:timing.recovery+timing.gap,
  };
}
