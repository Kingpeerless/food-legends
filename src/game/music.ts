// Small synthesized arcade loops; shared with the game's existing audio context.
const tracks=[
 [0,4,7,12,7,4,2,7,0,4,9,12,11,7,4,2],
 [0,3,7,10,12,7,3,7,0,5,10,12,15,10,5,3],
 [0,7,8,12,3,7,10,15,0,7,8,12,5,3,2,7],
 [0,3,6,10,12,10,6,3,0,5,7,12,10,7,5,2],
 [0,4,9,12,16,12,9,4,0,5,9,12,17,12,9,5],
 [0,3,7,12,13,12,10,7,0,3,6,10,13,10,6,3],
];
export function createMusic(){
 let bus:GainNode|undefined, next=0, step=0, current=-1;
 const notes=new Set<OscillatorNode>();
 function stop(){for(const n of notes)n.stop();notes.clear();if(bus){bus.disconnect();bus=undefined;}current=-1;}
 function tick(audio:AudioContext|undefined,track:number){
  if(!audio||audio.state!=='running'||track<0){if(bus)stop();return;}
  if(current!==track||!bus){stop();current=track;bus=audio.createGain();bus.gain.value=.50;bus.connect(audio.destination);step=0;next=audio.currentTime+.045;}
  const out=bus;
  const note=(hz:number,dur:number,vol:number,kind:OscillatorType,fall=hz)=>{
   const o=audio.createOscillator(),g=audio.createGain();o.type=kind;o.frequency.setValueAtTime(hz,next);o.frequency.exponentialRampToValueAtTime(fall,next+dur);
   g.gain.setValueAtTime(.0001,next);g.gain.linearRampToValueAtTime(vol,next+.009);g.gain.exponentialRampToValueAtTime(.0001,next+dur);
   o.connect(g);g.connect(out);notes.add(o);o.onended=()=>{notes.delete(o);o.disconnect();g.disconnect();};o.start(next);o.stop(next+dur);
  };
  if(next<audio.currentTime-.09)next=audio.currentTime+.03;
  const boss=track===6, seq=tracks[boss?3:track], tempo=[.164,.146,.155,.182,.149,.165,.124][track], transpose=[62,57,58,53,60,51,55][track];
  const hz=(semi:number)=>440*2**((transpose+semi-69)/12);
  while(next<audio.currentTime+.13){
   const beat=step%16, phrase=Math.floor(step/16)%4, root=(boss?[0,0,3,-2]:[0,0,5,-2])[phrase];
   if(beat%4!==3||phrase%2===1)note(hz(seq[beat]+root),tempo*.91,boss?.038:.031,boss?'square':'triangle');
   if(beat%2===0)note(hz(root-24+(beat%8===6?7:0)),tempo*1.5,.073,'triangle');
   if(beat%4===0)note(125,.096,boss?.078:.058,'sine',43);
   else if(beat%4===2)note(750,.034,.011,'square',410);
   next+=tempo;step++;
  }
 }
 return {tick,stop};
}
