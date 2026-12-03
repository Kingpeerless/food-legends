import { Container,Graphics } from 'pixi.js';
import { INK,box,line,oval,poly } from './cityArt.ts';
export function pizzaSlice(){
 const g=new Graphics();poly(g,[-11,-8,10,-5,-1,12],0xffd466,2);
 line(g,[-11,-8,-1,-10,10,-5],INK,6);line(g,[-11,-8,-1,-10,10,-5],0xef984d,3);
 oval(g,-3,-2,2.5,2.4,0xde5353);oval(g,3,1,2.2,2.1,0xde5353);return g;
}
export function makePizza(){
 const root=new Container(),body=new Container();root.addChild(body);
 const legs=[new Container(),new Container()];
 legs.forEach((leg,i)=>{leg.position.set(i?13:-13,-24);const g=new Graphics();line(g,[0,0,0,16],INK,9);line(g,[0,0,0,16],0xe8a552,4);box(g,-8,14,24,10,4,0xaf5b83,3);line(g,[-4,20,11,20],0xffe6ab,2);leg.addChild(g);body.addChild(leg);});
 const g=new Graphics();poly(g,[-24,-66,-47,-61,-54,-45,-34,-50,-45,-35,-15,-45],0x5b9b85,3);
 line(g,[-24,-49,-39,-42,-42,-29],INK,9);line(g,[-24,-49,-39,-42,-42,-29],0xe99150,4);oval(g,-43,-30,7,6,0xffebad,3);
 g.moveTo(-31,-78).quadraticCurveTo(0,-93,34,-77).quadraticCurveTo(24,-45,5,-23).quadraticCurveTo(-1,-18,-7,-25).quadraticCurveTo(-27,-50,-31,-78).closePath().fill(0xffd56a).stroke({color:INK,width:4});
 g.moveTo(-34,-78).quadraticCurveTo(-5,-96,34,-81).stroke({color:INK,width:13,cap:'round'});
 g.moveTo(-34,-78).quadraticCurveTo(-5,-96,34,-81).stroke({color:0xf1994a,width:8,cap:'round'});
 oval(g,-17,-68,5,4,0xe6665b,2);oval(g,19,-71,5,4,0xe6665b,2);oval(g,4,-34,5,4,0xe6665b,2);
 oval(g,-9,-59,5.5,8,0xfff6d7,2);oval(g,9,-58,5.5,8,0xfff6d7,2);oval(g,-7,-59,2.2,3.8,INK);oval(g,11,-58,2.2,3.8,INK);
 line(g,[-13,-69,-6,-71,-3,-69],INK,2);line(g,[5,-69,10,-69,15,-66],INK,2);line(g,[-4,-46,1,-44,7,-47],INK,2.5);
 body.addChild(g);
 const arm=new Container();arm.position.set(23,-41);const a=new Graphics();line(a,[0,6,11,10,18,2],INK,10);line(a,[0,6,11,10,18,2],0xe99150,4);box(a,11,-9,28,16,5,0x7e4c9b,3);box(a,28,-6,12,10,3,0xe4a9db,2);oval(a,12,6,6,6,0xffe4a4,2);line(a,[16,-4,24,-4],0xf8c9fa,2);arm.addChild(a);body.addChild(arm);
 return {root,body,legs,arm};
}
