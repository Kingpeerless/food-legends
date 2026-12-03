export const difficulty={
 story:{label:'Story',detail:'More health, gentler enemies',damage:.65,enemyHp:.8,health:25,tempo:1.22},
 arcade:{label:'Arcade',detail:'The original challenge',damage:1,enemyHp:1,health:0,tempo:1},
 hard:{label:'Hard',detail:'Tougher enemies, faster attacks',damage:1.32,enemyHp:1.2,health:0,tempo:.79},
} as const;
export type Difficulty=keyof typeof difficulty;
export const heroes={
 burger:{name:'Burger',hp:100,weapon:'Mini burgers',special:'Burger Meteor',short:'METEOR'},
 pizza:{name:'Pizza',hp:90,weapon:'Piercing slices',special:'Pizza Storm',short:'STORM'},
 fries:{name:'Fries',hp:82,weapon:'Rapid-fire fries',special:'Fry Frenzy',short:'FRENZY'},
} as const;
export type Hero=keyof typeof heroes;
