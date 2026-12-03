import { Container, Graphics, Text } from 'pixi.js';
import { FLOOR,H,INK,W,box,line,oval,poly } from './cityArt.ts';
function sign(text:string,x:number,y:number,size:number,color:number){const t=new Text({text,style:{fontFamily:'Arial',fontWeight:'900',fontSize:size,letterSpacing:2,fill:color}});t.anchor.set(.5);t.position.set(x,y);return t;}
export function interior(chapter:number){
 const root=new Container(),base=new Graphics(),gym=chapter===1, dungeon=chapter===3, harbor=chapter===4, fortress=chapter===5;
 const wall=harbor?0x739b9e:fortress?0x715d81:dungeon?0x564869:gym?0x6c587f:0x356972, trim=harbor?0xc4906f:fortress?0xc7926f:dungeon?0xa96571:gym?0xc9819d:0x6ea993, light=dungeon?0xffb76f:gym?0xffd68c:0xc8eeab, dark=dungeon?0x382942:gym?0x483a60:0x284953;
 root.addChild(base);
 box(base,0,0,4660,H,0,dark);box(base,0,145,4660,356,0,wall);box(base,0,180,4660,14,0,trim);box(base,0,434,4660,22,0,dark);box(base,0,456,4660,47,0,trim);line(base,[0,490,4660,490],dark,5);
 box(base,0,502,4660,146,0,gym?0x453c5a:0x394b59);line(base,[0,505,4660,505],light,4);line(base,[0,558,4660,558],trim,3);
 for(let x=0;x<4660;x+=50){line(base,[x,516,x+15,552],dark,2);if(x%100===0)box(base,x,570,50,5,2,trim);}
 const bays:Container[]=[];
 for(let i=0;i<20;i++){
  const x=i*238,c=new Container(),g=new Graphics();c.x=x;c.addChild(g);root.addChild(c);bays.push(c);
  box(g,4,144,14,346,3,dark,2);box(g,25,197,182,13,5,dark,3);box(g,49,197,129,5,3,light);
  if(harbor){
   box(g,19,228,207,193,4,0x78b7b1,3);for(let j=0;j<6;j++)line(g,[24,260+j*24,218,260+j*24],0xadcbc1,3);
   if(i%3===1){line(g,[38,378,38,231,174,231,174,320],0x4a596b,14);line(g,[38,378,38,231,174,231,174,320],0xd69b6b,7);oval(g,174,330,12,12,0xd69b6b,3);}
   for(let j=0;j<3;j++){const a=28+j*61;box(g,a,371-(j%2)*33,58,109+(j%2)*33,3,0xa96d60,3);box(g,a+5,377-(j%2)*33,48,96+(j%2)*33,3,0xd69b81,2);line(g,[a+8,462,a+48,392-(j%2)*33],0x8b5554,5);}
   box(g,31,270,175,31,4,0x4f5d6f,3);c.addChild(sign(i>7?'FORTRESS FERRY':'SNACK HARBOR',119,285,13,0xffdea2));
  }else if(fortress){
   box(g,27,220,184,268,22,0x3d344e,5);box(g,37,232,164,237,18,0x534060,4);
   box(g,52,249,135,89,8,0xb97479,3);box(g,59,256,121,75,5,0x362d48,3);
   poly(g,[84,305,94,272,112,292,132,271,146,304],0xf3b272,3);line(g,[84,310,147,310],0xf5ce95,4);
   for(let j=0;j<5;j++)box(g,50+j*28,377,18,75,4,0x776787,2);
   c.addChild(sign(i>7?'ON AIR':'KING’S GUARD',119,354,13,0xffd49b));
  }else if(dungeon){
   box(g,35,238,176,247,52,dark,5);box(g,48,249,149,228,42,0x493550,4);
   for(let j=0;j<5;j++){box(g,65+j*27,275,6,187,3,0x997183,2);line(g,[67+j*27,286,67+j*27,446],0xb98d96,1.5);}
   for(let j=0;j<5;j++){line(g,[20,226+j*52,39,226+j*52],0x846780,2);line(g,[208,226+j*52,235,226+j*52],0x846780,2);}
   oval(g,120,293,44,49,0x76485d);poly(g,[108,317,98,298,110,277,119,259,122,282,136,276,141,301,129,317],0xf2a361,3);oval(g,119,300,9,15,0xffe17c);box(g,103,317,34,9,4,0x9b6d78,3);
   box(g,64,413,112,31,5,0x392b42,3);c.addChild(sign(i>7?'RECIPE VAULT':'IRON PANTRY',120,429,12,light));
  }else if(gym){
   box(g,32,233,175,143,10,0xb99ab1,4);box(g,41,243,157,123,5,0x9dc1c2,3);
   poly(g,[48,248,123,248,59,355,47,355],0xc9dddd);line(g,[120,244,120,363],0x66878e,3);
   for(let k=0;k<3;k++){const dx=38+k*57;box(g,dx,332,51,151,4,k%2?0xd1989f:0xa982ab,3);for(let j=0;j<3;j++)line(g,[dx+12,345+j*6,dx+37,345+j*6],dark,2);box(g,dx+32,394,7,17,2,dark);}
   if(i%3===1){box(g,32,264,174,46,7,dark,3);c.addChild(sign(['','CARDIO CLUB',''][i%3],119,287,17,light));}
   if(i>=8&&i%2===0){box(g,30,239,177,61,7,0xaa597c,4);c.addChild(sign('CHAMPION’S RING',119,268,12,light));}
  }else{
   line(g,[20,272,117,272,117,219,221,219],INK,18);line(g,[20,272,117,272,117,219,221,219],0x7aaea8,11);
   box(g,49,280,145,179,26,0x73a891,4);box(g,60,297,123,141,23,0x456b6d,3);
   box(g,67,340-(i*18)%42,109,88+(i*18)%42,14,i%2?0x8cc286:0xcabc76);
   for(let k=0;k<6;k++){oval(g,78+(k*25)%78,361+(k*21+i*8)%60,3+k%3,3+k%3,light);}
   line(g,[84,312,84,407],0xd2ecc0,4);box(g,52,448,136,32,5,dark,3);
   box(g,28,253,183,38,6,dark,3);c.addChild(sign(['MIX / 01','BOTTLE / 02','HOLD / 03'][i%3],118,272,15,light));
   for(let k=0;k<4;k++)poly(g,[42+k*40,469,50+k*40,469,43+k*40,479,35+k*40,479],0xd5bf7a);
  }
 }
 return {root,show(left:number){bays.forEach(c=>{c.visible=c.x+238>left-30&&c.x<left+W+30;});}};
}
export function chapterBoss(chapter:number){
 const root=new Container(),body=new Container(),g=new Graphics();root.addChild(body);body.addChild(g);
 const gym=chapter===1;
 if(chapter===4){
  box(g,-83,-73,166,66,27,0x547e8b,5);box(g,-65,-112,130,58,13,0x7ab2a8,5);
  for(const x of [-65,65]){oval(g,x,-31,25,25,0x435b73,4);oval(g,x,-31,12,12,0xda9c79,3);}
  line(g,[-87,-91,-40,-45,37,-45,83,-98],INK,11);line(g,[-87,-91,-40,-45,37,-45,83,-98],0xe6b77c,6);
  box(g,-38,-166,76,65,15,0x9cb9a8,5);box(g,-43,-167,86,20,7,0x4f526f,4);poly(g,[-31,-161,-22,-183,22,-183,34,-161],0x405576,4);
  oval(g,0,-168,8,8,0xf5c172,2);box(g,-28,-139,56,20,5,0x425165,3);line(g,[-19,-132,-5,-128,6,-128,20,-133],0xffa785,4);line(g,[-12,-108,12,-109],INK,4);
 }else if(chapter===5){
  for(const x of [-62,19]){box(g,x,-48,43,49,15,0x523756,4);box(g,x-7,-20,56,20,6,0xa77581,3);}
  poly(g,[-61,-141,-94,-27,-63,-15,-42,-49,42,-49,64,-15,96,-29,58,-141],0x994967,5);
  box(g,-54,-126,108,88,19,0x6b5180,5);box(g,-49,-67,98,16,4,0xab707d,3);oval(g,0,-58,14,12,0xffcb6f,3);
  oval(g,-66,-94,24,25,0xca8f80,4);oval(g,67,-96,24,25,0xca8f80,4);
  box(g,-39,-170,78,62,19,0xc88c78,5);poly(g,[-40,-162,-47,-194,-23,-178,0,-204,23,-178,46,-194,40,-162],0xf4bc69,5);
  oval(g,0,-178,7,10,0xf18581,2);poly(g,[-28,-148,-5,-142,-7,-130,-26,-133],0xffebc0,3);poly(g,[28,-148,5,-142,7,-130,26,-133],0xffebc0,3);oval(g,-14,-138,4,4,INK);oval(g,13,-138,4,4,INK);line(g,[-15,-119,0,-123,14,-119],INK,4);
 }else if(chapter===3){
  for(const x of [-60,17]){box(g,x,-38,46,38,11,0x57334f,5);line(g,[x+10,-12,x+35,-12],0xe5a884,4);}
  box(g,-47,-199,94,88,27,0xa9708d,6);box(g,-27,-179,54,45,15,0x372d44,4);
  oval(g,-1,-80,74,69,0x725272,6);oval(g,0,-83,61,54,0xa76c86,4);
  for(const x of [-78,78]){oval(g,x,-75,22,26,0xa0768a,5);line(g,[x-10,-79,x+9,-79],0xe6a790,4);}
  box(g,-51,-118,102,35,9,0x4d3654,4);poly(g,[-38,-111,-7,-105,-11,-91,-34,-92],0xffd38a,3);poly(g,[38,-111,7,-105,11,-91,34,-92],0xffd38a,3);oval(g,-20,-100,4,5,INK);oval(g,20,-100,4,5,INK);
  line(g,[-17,-66,0,-58,17,-66],INK,5);box(g,-34,-40,68,14,4,0xd08f79,3);
 }else if(gym){
  for(const x of [-50,16]){box(g,x,-48,39,45,10,0x693b6c,5);box(g,x-7,-19,58,19,7,0x433452,4);line(g,[x+2,-12,x+36,-12],0xffdc91,3);}
  oval(g,-56,-96,37,40,0xcf806f,5);oval(g,56,-96,37,40,0xcf806f,5);
  box(g,-54,-128,108,91,31,0x93558c,5);poly(g,[-45,-106,-22,-84,22,-84,45,-106,43,-56,-42,-56],0xdc779e,4);
  box(g,-47,-57,94,18,5,0x563956,4);box(g,-22,-61,44,26,8,0xf0b64f,4);oval(g,0,-48,8,8,0xffe49a,2);
  for(const x of [-72,72]){oval(g,x,-89,27,27,0xd45977,5);line(g,[x-13,-97,x+10,-97],0xfc9a9c,4);}
  box(g,-39,-170,78,67,26,0xe49c76,5);box(g,-40,-172,80,20,9,0x4f3d78,4);line(g,[-30,-161,31,-161],0xf2a4bd,3);
  poly(g,[-25,-139,-4,-134,-6,-124,-24,-126],0xffebbe,3);poly(g,[25,-139,4,-134,6,-124,24,-126],0xffebbe,3);oval(g,-13,-130,4,4,INK);oval(g,12,-130,4,4,INK);
  line(g,[-14,-116,0,-120,14,-116],INK,4);
 }else{
  for(const x of [-64,13]){box(g,x,-34,54,34,12,0x37515d,5);line(g,[x+6,-21,x+46,-21],0x809c86,4);}
  line(g,[-78,-53,-88,-105,-63,-132],INK,18);line(g,[-78,-53,-88,-105,-63,-132],0xd8995b,10);
  line(g,[70,-53,83,-94,76,-140],INK,18);line(g,[70,-53,83,-94,76,-140],0xd8995b,10);
  box(g,-63,-146,126,120,24,0x60948a,5);box(g,-46,-144,92,101,19,0x3e6265,4);
  box(g,-40,-116,80,67,12,0xacbb64);oval(g,-8,-87,10,7,0xdfd277);oval(g,24,-100,7,7,0xdfd277);oval(g,14,-62,6,6,0xdfd277);
  box(g,-63,-176,126,29,10,0xb2b0a0,5);box(g,-27,-189,54,15,4,0xeeac64,4);
  box(g,-37,-122,74,32,9,0x35465b,4);poly(g,[-27,-115,-8,-111,-8,-102,-26,-104],0xffa161,2);poly(g,[27,-115,8,-111,8,-102,26,-104],0xffa161,2);
  line(g,[-17,-79,2,-84,20,-79],INK,4);box(g,-74,-53,148,24,7,0x874f69,4);for(let k=-60;k<=57;k+=20)line(g,[k,-48,k+7,-36],0xf2b875,4);
 }
 return {root,body};
}
export function warningLane(g:Graphics,x:number,wide:number,color:number){
 g.rect(x-wide,246,wide*2,FLOOR-246).fill({color,alpha:.16});
 g.moveTo(x,250).lineTo(x,FLOOR-16).stroke({color,width:2,alpha:.59});oval(g,x,FLOOR-6,wide,10,color,2);
}
