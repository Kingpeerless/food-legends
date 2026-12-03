import { Container, Graphics, Text } from 'pixi.js';

export const W = 1152, H = 648, FLOOR = 530;
export const INK = 0x2c2036;
export const streets = ['Main Street', 'Soda Strip', 'Snack Row', 'Iron Plaza'];
export type Mob = 'dumbbell' | 'kettle' | 'treadmill' | 'boss';
const edge = (g: Graphics, c: number, line: number) => { g.fill(c); if (line) g.stroke({color: INK, width: line, join: 'round', cap: 'round'}); };
export function box(g:Graphics,x:number,y:number,w:number,h:number,r:number,c:number,l=0){edge(g.roundRect(x,y,w,h,r),c,l);}
export function oval(g:Graphics,x:number,y:number,w:number,h:number,c:number,l=0){edge(g.ellipse(x,y,w,h),c,l);}
export function poly(g:Graphics, pts:number[],c:number,l=0){edge(g.poly(pts),c,l);}
export function line(g:Graphics, pts:number[],c:number,w:number){g.moveTo(pts[0],pts[1]);for(let i=2;i<pts.length;i+=2)g.lineTo(pts[i],pts[i+1]);g.stroke({color:c,width:w,cap:'round',join:'round'});}
function label(s:string,x:number,y:number,size:number,c=INK){const a=new Text({text:s,style:{fontFamily:'Arial, sans-serif',fontWeight:'900',fontSize:size,fill:c,letterSpacing:1.2}});a.anchor.set(.5);a.position.set(x,y);return a;}
function bun(g:Graphics,x:number,y:number,s:number){
 g.moveTo(x-32*s,y).bezierCurveTo(x-31*s,y-33*s,x+31*s,y-35*s,x+32*s,y).quadraticCurveTo(x+22*s,y+6*s,x-24*s,y+5*s).closePath();edge(g,0xf6a645,4*s);
 g.moveTo(x-26*s,y-5*s).quadraticCurveTo(x-20*s,y-23*s,x+8*s,y-24*s).stroke({color:0xffcf69,width:3*s,cap:'round'});
 for(const [a,b,r] of [[-15,-12,-1],[0,-18,1],[14,-13,1],[-3,-8,-1],[21,-7,-1]]) line(g,[x+a*s,y+b*s,x+(a+3)*s,y+(b+r*2)*s],0xffedb3,2.6*s);
}
export function miniBurger(){const g=new Graphics();box(g,-10,1,20,8,4,0xf6a645,2);box(g,-11,-1,22,5,2,0x79412c,2);line(g,[-9,-2,-4,0,1,-3,7,-1,10,-3],0x82c753,2.5);bun(g,0,-3,.33);return g;}
export function makeBurger(){
 const root=new Container(), body=new Container();root.addChild(body);
 const legs=[new Container(),new Container()];
 legs.forEach((p,i)=>{p.position.set(i?14:-14,-21);const g=new Graphics();line(g,[0,0,-2,14],INK,9);line(g,[0,0,-2,13],0xdd6744,4);box(g,-9,11,24,10,5,i?0xffc84f:0xf05247,3);line(g,[-5,17,11,17],0xffefcc,2);p.addChild(g);body.addChild(p);});
 const g=new Graphics();
 poly(g,[-22,-63,-39,-64,-58,-48,-37,-48,-46,-35,-20,-42],0xe64b51,3);
 line(g,[-22,-48,-38,-42,-41,-31],INK,10);line(g,[-22,-48,-38,-42,-41,-31],0xf29245,5);oval(g,-42,-31,7,7,0xffe7b8,3);
 box(g,-32,-40,64,19,9,0xe9903a,4);box(g,-34,-46,68,14,6,0x75412d,4);
 poly(g,[-34,-45,-25,-48,-17,-44,-7,-49,5,-45,17,-49,28,-46,33,-48,34,-42,23,-39,13,-43,4,-39,-8,-43,-18,-39,-26,-42,-34,-40],0x7dd65e,2.5);
 poly(g,[2,-46,24,-46,15,-35],0xffde4d,2);bun(g,0,-49,1.04);
 oval(g,-9,-54,6,9,0xfff7da,2);oval(g,10,-54,6,9,0xfff7da,2);
 oval(g,-7,-54,2.5,4,INK);oval(g,12,-54,2.5,4,INK);
 line(g,[-16,-62,-7,-64,-4,-62],INK,2.6);line(g,[6,-63,14,-65,17,-62],INK,2.6);
 g.moveTo(-7,-33).quadraticCurveTo(1,-24,9,-34).quadraticCurveTo(1,-30,-7,-33).fill(INK); oval(g,24,-50,4,2,0xfa7a62);
 body.addChild(g);
 const arm=new Container();arm.position.set(23,-41);const a=new Graphics();line(a,[0,7,11,11,18,2],INK,11);line(a,[0,7,11,11,18,2],0xf29245,5);box(a,12,-8,25,15,5,0x3b9a80,3);box(a,27,-6,13,10,3,0x9fecae,2.5);oval(a,13,6,7,6,0xffe7b8,2.5);line(a,[17,-4,24,-4],0xd2fcca,2);arm.addChild(a);body.addChild(arm);
 return {root,body,legs,arm};
}
function face(g:Graphics,x:number,y:number,evil=0xf95171){
 poly(g,[x-20,y-9,x-3,y-4,x-6,y+5,x-18,y+4],0xffecd8,2.6);
 poly(g,[x+20,y-9,x+3,y-4,x+6,y+5,x+18,y+4],0xffecd8,2.6);
 oval(g,x-10,y,3.4,4,evil);oval(g,x+9,y,3.4,4,evil);
 box(g,x-10,y+12,19,8,3,INK); line(g,[x-5,y+13,x+4,y+13],0xffe8cd,2);
}
export function monster(kind:Mob){
 const root=new Container(), body=new Container(), g=new Graphics();root.addChild(body);
 if(kind==='boss'){
   const legs = new Graphics();box(legs,-44,-39,35,36,13,0x3b375b,4);box(legs,10,-39,35,36,13,0x3b375b,4);box(legs,-55,-17,46,17,7,0x263145,4);box(legs,10,-17,50,17,7,0x263145,4);root.addChildAt(legs,0);
   oval(g,-53,-86,30,45,0xac659f,5);oval(g,53,-86,30,45,0xac659f,5);oval(g,-62,-110,24,27,0xd58eb3,5);oval(g,62,-110,24,27,0xd58eb3,5);box(g,-48,-130,96,101,32,0xbd72a9,5);
   poly(g,[-46,-105,-27,-91,-20,-83,20,-83,27,-91,46,-105,43,-50,26,-27,-27,-27,-43,-49],0x427d9d,4);
   oval(g,-17,-85,16,9,0xdc91b3);oval(g,17,-85,16,9,0xdc91b3);box(g,-19,-60,38,17,6,0xf7be60,3);line(g,[-8,-52,9,-52],INK,3);
   box(g,-102,-151,204,13,5,0x9bb4cd,4);
   for(const x of [-103,71]){box(g,x,-178,31,66,9,0x382b55,5);box(g,x+6,-175,20,60,7,0x65517a,3);line(g,[x+12,-166,x+12,-125],0x9b739c,3);}
   box(g,-38,-165,76,67,18,0x624c7b,5);box(g,-31,-159,62,17,5,0xdf5270,3);face(g,0,-129);poly(g,[-13,-163,-3,-163,0,-155,7,-163,16,-163,4,-149,-3,-149],0xffcd61);ovalsRivet(g,[-28,28],-138);
 } else {
   for(const x of [-18,18]){line(g,[x,-23,x*.85,-9],INK,10);box(g,x-10,-11,23,11,5,0x3f345a,3);line(g,[x-4,-6,x+7,-6],0x8d7da3,2.4);}
   if(kind==='dumbbell'){
    box(g,-38,-45,76,15,5,0xa2a6c8,4);
    box(g,-45,-62,19,55,6,0x716298,4);box(g,25,-62,19,55,6,0x716298,4);
    box(g,-35,-58,17,48,6,0x9182b2,3);box(g,17,-58,17,48,6,0x9182b2,3);
    box(g,-24,-57,48,46,11,0x54446f,4);line(g,[-17,-50,15,-50],0xa191c2,3);face(g,0,-33);
   } else if(kind==='kettle'){
    box(g,-23,-79,46,41,13,0x76649a,4);box(g,-12,-68,24,19,5,0x34314e,3);
    g.moveTo(-34,-28).bezierCurveTo(-33,-74,31,-74,34,-28).quadraticCurveTo(32,-9,17,-9).lineTo(-17,-9).quadraticCurveTo(-34,-12,-34,-28).closePath();edge(g,0x438d93,4);
    g.moveTo(-26,-35).quadraticCurveTo(-23,-50,-11,-54).stroke({width:4,color:0x8adeca,cap:'round'});face(g,1,-34);ovalsRivet(g,[-24,24],-24);
   } else {
    poly(g,[-45,-22,27,-22,46,-6,-47,-6,-53,-11],0x503e71,4);
    line(g,[-40,-15,24,-15,36,-10],0x9b83af,3);line(g,[30,-13,20,-62,5,-68],INK,11);line(g,[30,-13,20,-62,5,-68],0x9f8ebc,5);
    box(g,-42,-66,59,41,9,0x645888,4);box(g,-37,-60,48,28,5,0x303250,2);face(g,-12,-48,0xff765d);ovalsRivet(g,[-42,35],-10);
   }
 }
 body.addChild(g);return {root,body};
}
function ovalsRivet(g:Graphics,xs:number[],y:number){for(const x of xs)oval(g,x,y,2.5,2.5,0xe2b9bc,1.4);}

function cloud(g:Graphics,x:number,y:number,s:number){oval(g,x,y,55*s,13*s,0xffefd7);oval(g,x-24*s,y-7*s,23*s,15*s,0xffefd7);oval(g,x+2*s,y-12*s,25*s,23*s,0xffefd7);oval(g,x+26*s,y-4*s,21*s,14*s,0xffefd7);}
export function skyline(){
 const root=new Container(), g=new Graphics(); root.addChild(g);
 for(let i=0;i<36;i++){
  const t=i/35;const c=(Math.round(123+115*t)<<16)|(Math.round(205+26*t)<<8)|Math.round(218-29*t);
  g.rect(0,i*14,3500,14).fill(c);
 }
 oval(g,894,206,105,105,0xffebad);oval(g,894,206,92,92,0xffdc90);
 for(let i=0;i<13;i++)cloud(g,60+i*240+(i%3)*38,136+(i*47)%100,.55+(i%4)*.2);
 for(let i=0;i<57;i++){const x=i*61, h=35+(i*39)%110;box(g,x,412-h,55,h+45,3,i%2?0x8cb7c4:0x9fc6c9);for(let j=0;j<3;j++)for(let k=0;k<3;k++)box(g,x+8+j*15,424-h+k*15,6,7,1,0xc3dad4);}
 return root;
}
const shops = [
 ['BURGER HQ','HOME OF THE BIG STACK',0xe88768,0xc94d50,0xffd679],['SODA POP','ICE COLD • ALL DAY',0x79bcb3,0x318b85,0xffdf9b],['FRY CLUB','SALTY SINCE ’99',0xe9ac69,0xd06b43,0xffe496],['DONUT DEN','GOOD GLAZE ONLY',0xc995bb,0x9e588d,0xffe0b5],
 ['TACO TIME','EXTRA CRUNCH',0x8ab69e,0x517f6d,0xffdf9e],['SHAKE SHACK','MIX IT UP!',0x77a9be,0x507797,0xffd7a7],['PIZZA PLANET','BY THE SLICE',0xda8768,0x9c5160,0xffdd8c],['IRON GYM','NO SNACKS ALLOWED',0x887c9f,0x564769,0xf5c376]
] as const;
function shop(root:Container,g:Graphics,x:number,y:number,w:number,i:number){
 const [name,sub,col,trim,cream]=shops[i%shops.length];
 box(g,x,y,w,488-y,6,col,4);box(g,x-8,y,w+16,13,4,trim,4);line(g,[x+4,y+4,x+w-4,y+4],cream,2);
 for(let k=0;k<3;k++){
  const wx=x+19+k*(w-24)/3;
  box(g,wx,y+24,31,34,4,trim,2);box(g,wx+4,y+28,23,25,2,0x9fd3cb);line(g,[wx+15,y+28,wx+15,y+54],trim,2);line(g,[wx+5,y+40,wx+26,y+40],trim,2);
 }
 box(g,x+10,354,w-20,48,7,trim,3.5);box(g,x+17,360,w-34,36,4,cream,2);
 root.addChild(label(name,x+w/2,371,w>190?19:15));root.addChild(label(sub,x+w/2,387,7.1));
 box(g,x+15,420,w*.55,55,4,trim,3);box(g,x+20,426,w*.55-10,44,3,0x457780,2);
 poly(g,[x+25,430,x+57,430,x+35,467,x+24,467],0x79b1ad);line(g,[x+w*.30,429,x+w*.30,468],trim,3);
 box(g,x+w*.68,417,w*.25,68,5,trim,3);box(g,x+w*.705,422,w*.20,38,3,0x6faaa9,2);oval(g,x+w*.885,467,2.5,2.5,cream);
 poly(g,[x+7,400,x+w-7,400,x+w+2,423,x-2,423],cream,3);
 const n=10;
 for(let k=0;k<n;k+=2){const a=x+7+(w-14)*k/n,b=x+7+(w-14)*(k+1)/n;poly(g,[a,402,b,402,x-1+(w+2)*(k+1)/n,422,x-1+(w+2)*k/n,422],trim);}
 for(let k=0;k<n;k++){const a=x-1+(w+2)*(k+.5)/n;oval(g,a,423,(w+2)/n*.49,5,k%2?cream:trim);}
 if(i%8===0){
  box(g,x+w*.5-6,y-59,12,60,4,trim,3);const b=new Container();b.position.set(x+w*.5,y-34);b.scale.set(.79);b.rotation=-.12;const a=new Graphics();oval(a,0,-6,51,44,0xffe9a6,4);box(a,-33,0,66,16,9,0xf6a645,4);box(a,-36,-8,72,15,5,0x79412c,4);line(a,[-33,-8,-20,-3,-10,-9,0,-5,12,-10,22,-4,33,-9],0x78bc50,5);bun(a,0,-11,1.06);b.addChild(a);root.addChild(b);
 }
 if(i%8===1){const a=x+w*.73;box(g,a-3,y-47,6,48,2,trim,2);poly(g,[a-19,y-45,a+19,y-45,a+12,y-9,a-12,y-9],0xf17a75,3);line(g,[a+2,y-46,a+7,y-63,a+15,y-63],INK,3);line(g,[a-23,y-46,a+23,y-46],cream,5);root.addChild(label('POP',a,y-30,11,0xffedcd));}
}
const buildings=Array.from({length:20},(_,i)=>({x:i*229+18+(i%3)*7,y:278+(i*19)%31,w:[205,198,185,211][i%4]}));
export const citySurfaces=buildings.flatMap(({x,y,w})=>[
 {left:x-6,right:x+w+6,y:y-2,roof:true},
 {left:x+6,right:x+w-6,y:399,roof:false},
]);
export function scenery(){
 const root=new Container(),g=new Graphics();
 const storefronts=buildings.map(({x,y,w},i)=>{
  const c=new Container(), art=new Graphics();c.addChild(art);root.addChild(c);
  shop(c,art,x,y,w,i);
  return {c,x};
 });
 root.addChild(g);
 box(g,0,471,4650,31,0,0xf0c097);box(g,0,493,4650,8,0,0xe29885);line(g,[0,493,4650,493],INK,3);
 for(let i=0;i<104;i++){const x=i*46;line(g,[x,475,x+12,493],0xd6a089,1.5);}
 box(g,0,502,4650,146,0,0x49415b);box(g,0,503,4650,18,0,0x5d4c66);line(g,[0,503,4650,503],0x8c6472,2);
 for(let i=0;i<54;i++){const x=i*90;box(g,x,550,52,4,2,0xedbd80);line(g,[x+16,538,x+28,537,x+35,539],0x65536c,2);}
 for(let i=0;i<13;i++){const x=85+i*342;box(g,x,367,5,111,2,0x375e6b,2);line(g,[x+3,369,x+4,360,x+11,355,x+22,355],0x375e6b,4);oval(g,x+23,357,10,5,0xffe6a5,2);box(g,x-4,472,13,6,2,0x375e6b,2);}
 for(let i=0;i<11;i++){const x=107+i*419;box(g,x,456,42,23,4,0xa35c58,2);box(g,x-3,453,48,6,2,0xdb8571,2);oval(g,x+8,449,10,11,0x5d9474,2);oval(g,x+29,445,14,15,0x76ac76,2);oval(g,x+19,440,10,12,0x91c181,2);}
 for(let i=0;i<5;i++){const x=110+i*897;for(let j=0;j<5;j++)poly(g,[x+j*15,504,x+j*15+8,504,x+j*15+12,543,x+j*15+3,543],0x827087);}
 const show=(left:number)=>{for(const {c,x} of storefronts)c.visible=x+240>left-40&&x<left+W+40;};
 show(0);return {root,show};
}
