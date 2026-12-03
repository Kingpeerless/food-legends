import type { Attack } from './campaign.ts';
import type { Difficulty } from './options.ts';

// Seconds to read the windup, then seconds of full-damage recovery.
const attacks:Record<Attack,readonly [number,number]>={
 shockwave:[.86,1.12], plates:[.80,.96], charge:[.91,1.15], falling:[1.04,1.22],
 belt:[.82,1.02], pincer:[1.02,1.16], sludge:[1.04,1.18], spray:[.86,1.02],
};
export function bossTiming(attack:Attack,mode:Difficulty,phase:number){
 const [windup,open]=attacks[attack], late=phase===2;
 const warning=Math.max(.70,windup+(mode==='story'?.12:mode==='hard'?-.08:0)-(late?.05:0));
 const recovery=Math.max(.84,open+(mode==='story'?.14:mode==='hard'?-.10:0)-(late?.08:0));
 return {warning,recovery,gap:mode==='story'?.48:mode==='hard'?.21:.34};
}
