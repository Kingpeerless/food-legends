import type { Hero } from './options.ts';

export const recruits={
 pizza:{chapter:1,cost:24,unlock:'Clear Fast Food City'},
 fries:{chapter:2,cost:40,unlock:'Clear Muscle Gym'},
} as const;
export type Recruit=Exclude<Hero,'burger'>;
export const weapons={
 standard:{name:'Standard',icon:'●',cost:0,damage:1,delay:1,reach:1,aim:640,velocity:750,spread:[0],hint:'Balanced fire',tradeoff:'Your hero’s original single-shot weapon.'},
 spread:{name:'Spread Blaster',icon:'✦',cost:30,damage:.46,delay:1.24,reach:.43,aim:390,velocity:750,spread:[-.26,0,.26],hint:'Three-shot fan',tradeoff:'Best up close. Shorter reach, weaker shots, and slower volleys.'},
 launcher:{name:'Long-Range Launcher',icon:'◎',cost:40,damage:1.25,delay:1.9,reach:1.36,aim:980,velocity:1040,spread:[0],hint:'Fast, focused shot',tradeoff:'Hits from farther away, but takes almost twice as long between shots.'},
} as const;
export type Weapon=keyof typeof weapons;
export type SideWeapon=Exclude<Weapon,'standard'>;
export type WeaponStock=Record<SideWeapon,boolean>;
export type ShopPage='weapons'|'upgrades'|'heroes';
export function readLoadout(value:unknown,selected:unknown){
 const v=(value&&typeof value==='object'?value:{}) as Partial<WeaponStock>;
 const ownedWeapons:WeaponStock={spread:v.spread===true,launcher:v.launcher===true};
 const weapon:Weapon=(selected==='spread'||selected==='launcher')&&ownedWeapons[selected]?selected:'standard';
 return {weapon,ownedWeapons};
}
export const upgradeList={
 power:{name:'Power',tag:'Heavier hits',icon:'✦',prices:[12,24,42],bonus:15},
 speed:{name:'Fire Rate',tag:'Less time between shots',icon:'ϟ',prices:[14,28,46],bonus:8},
 range:{name:'Range',tag:'Shots and auto-aim reach farther',icon:'◎',prices:[10,22,36],bonus:15},
} as const;
export type Upgrade=keyof typeof upgradeList;
export type Arsenal=Record<Upgrade,number>;
export const emptyArsenal:Arsenal={power:0,speed:0,range:0};
export function readArsenal(value:unknown):Arsenal{
 const record=(value&&typeof value==='object'?value:{}) as Partial<Record<Upgrade,unknown>>;
 return Object.fromEntries((Object.keys(upgradeList) as Upgrade[]).map(id=>{
  const level=record[id];return [id,typeof level==='number'&&Number.isInteger(level)?Math.min(upgradeList[id].prices.length,Math.max(0,level)):0];
 })) as Arsenal;
}
export const powerBonus=(a:Arsenal)=>1+a.power*upgradeList.power.bonus/100;
export const fireDelay=(a:Arsenal)=>1/(1+a.speed*upgradeList.speed.bonus/100);
export const reachBonus=(a:Arsenal)=>1+a.range*upgradeList.range.bonus/100;
