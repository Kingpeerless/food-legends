export interface BossPursuitInput {
  bossX:number;
  playerX:number;
  speed:number;
  deltaSeconds:number;
  preferredRange:number;
  backoffDistance:number;
}

export interface BossPursuitResult {
  x:number;
  face:number;
  distance:number;
}

/** Move a boss toward a target outside its preferred range and back away when too close. */
export function advanceBossPursuit(input:BossPursuitInput):BossPursuitResult {
  const delta=input.playerX-input.bossX;
  const distance=Math.abs(delta);
  const face=delta>=0?1:-1;
  let x=input.bossX;
  if(distance>input.preferredRange||distance<input.backoffDistance){
    x+=face*(distance>input.preferredRange?1:-.64)*input.speed*input.deltaSeconds;
  }
  return {x,face,distance};
}

export interface BossDashInput {
  x:number;
  dash:number;
  face:number;
  deltaSeconds:number;
  speed:number;
  playerX:number;
  playerY:number;
  floor:number;
  contactRange:number;
  contactDamage:number;
}

export interface BossDashResult {
  x:number;
  dash:number;
  finished:boolean;
  contactDamage:number;
}

/** Advance a boss charge and report contact damage using the current player hit condition. */
export function advanceBossDash(input:BossDashInput):BossDashResult {
  const x=input.x+input.face*input.speed*input.deltaSeconds;
  const dash=input.dash-input.deltaSeconds;
  const touching=Math.abs(input.playerX-x)<input.contactRange&&input.playerY>input.floor-74;
  return {
    x,
    dash,
    finished:dash<=0,
    contactDamage:touching?input.contactDamage:0,
  };
}
