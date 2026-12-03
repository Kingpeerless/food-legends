import { Container,Graphics } from 'pixi.js';
import { box,line,oval,poly,INK } from './cityArt.ts';
export function fry(){const g=new Graphics();box(g,-11,-3,22,6,2,0xffcb58,2);line(g,[-8,-1,7,-1],0xffe898,1.5);return g;}
export function makeFries(){
 const root=new Container(),body=new Container(),legs=[new Container(),new Container()],arm=new Container();root.addChild(body);
 legs.forEach((leg,i)=>{leg.position.set(i?15:-15,-23);const g=new Graphics();line(g,[0,0,-2,17],INK,9);line(g,[0,0,-2,16],0xe99847,4);box(g,-7,12,23,11,5,0x4c9790,3);line(g,[-1,18,12,18],0xc2efd1,2);leg.addChild(g);body.addChild(leg);});
 const g=new Graphics();poly(g,[-23,-64,-50,-58,-54,-36,-31,-43,-22,-40],0x438b96,3);
 for(let i=0;i<6;i++){const a=-29+i*9,top=-76-[7,19,9,24,13,2][i];poly(g,[a,top,a+10,top-2,a+16,-53,a+5,-51],i%2?0xffde70:0xf4b644,3);line(g,[a+4,top+4,a+8,-61],0xffe9a1,2);}
 poly(g,[-32,-69,-18,-64,16,-64,34,-70,26,-26,16,-22,-17,-22,-26,-28],0xe45b68,4);
 poly(g,[-26,-60,-17,-56,16,-56,27,-62,24,-52,-23,-50],0xfe9b7d);
 oval(g,-9,-51,6,8,0xfff5cb,2);oval(g,9,-52,6,8,0xfff5cb,2);oval(g,-7,-51,2.4,4,INK);oval(g,11,-52,2.4,4,INK);
 line(g,[-8,-36,0,-33,9,-38],INK,3);poly(g,[-8,-28,6,-28,1,-24],0xffdc78);
 body.addChild(g);arm.position.set(23,-41);const a=new Graphics();line(a,[0,5,9,10,19,1],INK,9);line(a,[0,5,9,10,19,1],0xe99847,4);box(a,12,-8,29,15,5,0x378184,3);box(a,28,-6,14,10,3,0xf3c06a,2);oval(a,13,7,6,6,0xffe9b8,2);arm.addChild(a);body.addChild(arm);return {root,body,legs,arm};
}
