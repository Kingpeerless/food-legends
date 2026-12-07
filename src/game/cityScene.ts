import { Container, Graphics, Rectangle, Text, type Application, type FederatedPointerEvent, type Ticker } from 'pixi.js';
import type { Stage } from './stage.ts';
import { W,H,FLOOR,INK,box,oval,poly,line,skyline,scenery,citySurfaces,makeBurger,monster,miniBurger,type Mob } from './cityArt.ts';
import { store, type AppState } from '../state/store.ts';
import { flushProgress, progressChanged } from '../state/progress.ts';
import { pizzaSlice, makePizza } from './pizzaArt.ts';
import { event } from '../sdk/runSdk.ts';
import { chapters, dispatches, objectives, radioBoss, warnings, type Attack } from './campaign.ts';
import { difficulty, heroes } from './options.ts';
import { fry, makeFries } from './friesArt.ts';
import { createMusic } from './music.ts';
import { emptyArsenal, reachBonus, weapons, type Weapon } from './arsenal.ts';
import { interior, chapterBoss, warningLane } from './chapterArt.ts';
import { prepareBossAttack, resolveBossAttack, resolveBossDashRecovery } from './simulation/bossCombat.ts';
import { enemyHealth, receivedDamage } from './combatDamage.ts';
import { resolveEnemyHit } from './simulation/combat.ts';
import { resolveBossHit } from './simulation/bossHit.ts';
import { resolvePlayerFiring } from './simulation/playerFiring.ts';
import { advanceProjectile, projectileHitsPlayer, projectileHitsEnemy, isProjectileOutOfBounds } from './simulation/projectiles.ts';
import { advanceBossDash, advanceBossPursuit } from './simulation/bossMovement.ts';
import { advancePlayerHorizontal, advancePlayerGravity, resolvePlayerJump } from './simulation/playerMotion.ts';
import { spawnFallingSpecialImpactVisual, spawnMuzzleFlashVisual, updateFallingSpecialVisual } from './combatSpecialVisuals.ts';
import { recordChapterCompletion, recordMainBossVictory } from '../state/achievements.ts';
import { createFoodCoinVisual, drawBossGuardVisual, drawEnemyHealthBar, drawShieldVisual, enemyHitStyle, spawnFeedbackPuff, spawnFeedbackRing, spawnFeedbackText, updateFeedbackParticles, type FeedbackParticle } from './combatFeedback.ts';
import { requestSurvivalScoreToken, submitSurvivalScore } from './survivalLeaderboard.ts';
import { FixedStepAccumulator } from './simulation/fixedStep.ts';
import { ReplayRecorder, copyRunReplay, type ReplayOutcomeHint, type ReplayRunConfig, type ReplayControlAction, type RunReplay } from './simulation/replay.ts';
import { BOSS_ENCOUNTER_MAX_TICKS, BOSS_ENCOUNTER_REPLAY_VERSION, GIANT_BARBELL_CHALLENGE, type BossEncounterInputFrame, type BossEncounterReplay } from './simulation/bossEncounter.ts';

export type Action = 'left'|'right'|'jump'|'fire'|'auto'|'blast'|'start'|'pause'|'mute'|'crew'|'chapter'|'next'|'checkpoint'|'drop'|'survival';
type WalletBoundBossChallenge = { challengeId: string; challengeToken: string; walletAddress: string; walletSignature: string };

let lastCompletedReplay: RunReplay | undefined;
export function getLastRunReplay(): RunReplay | undefined {
 return lastCompletedReplay ? copyRunReplay(lastCompletedReplay) : undefined;
}
let receiver: ((action:Action, down:boolean, source:string)=>void)|undefined;
export const control = (action:Action, down=true, source='hud') => receiver?.(action,down,source);
const binds: Record<string,Action>={ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',ArrowUp:'jump',KeyW:'jump',Space:'jump',ArrowDown:'drop',KeyS:'drop',KeyJ:'fire',KeyX:'fire',KeyF:'auto',KeyE:'blast',Enter:'start',Escape:'pause',KeyP:'pause',KeyM:'mute'};

const stats={dumbbell:{hp:30,speed:114,w:36,h:58,points:100,tint:0xc69ae1},kettle:{hp:48,speed:86,w:31,h:65,points:160,tint:0x7deac9},treadmill:{hp:38,speed:91,w:43,h:63,points:200,tint:0xd2aaf6},boss:{hp:620,speed:72,w:83,h:172,points:2000,tint:0xe793b8}};
type Surface=(typeof citySurfaces)[number];
type Enemy = ReturnType<typeof monster> & {type:Mob,x:number,y:number,hp:number,wait:number,warn:number,pattern:number,dash:number,face:number,flash:number,recovery:number,orbit:number,windup:number,aimSlope:number,shotReady:boolean,perch?:Surface,hop?:{x0:number;y0:number;x1:number;y1:number;t:number;surface?:Surface},bar:Graphics,shadow:Graphics,guard:Graphics};
type Shot={g:Graphics,x:number,y:number,dx:number,dy:number,ttl:number,damage:number,r:number,enemy:boolean,life:number,weapon:Weapon,hits?:Set<Enemy>};
type DropKind='coin'|'double'|'rapid'|'health'|'shield';
type Drop={root:Container,x:number,y:number,dx:number,dy:number,age:number,kind:DropKind};
type Puff=FeedbackParticle;
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
const tint={coin:0xffcd54,double:0xff916e,rapid:0xffdf62,health:0xfa7791,shield:0x70ead0};
const powers={double:'DOUBLE DAMAGE',rapid:'RAPID FIRE',health:'+32 HEALTH',shield:'SHIELD UP'};

export function createCityScene(app:Application,stage:Stage){
 const fixedStep = new FixedStepAccumulator();
 let simulationTick=0, replayRecorder:ReplayRecorder|undefined;
 let bossChallengeMode=false, activeBossChallenge:WalletBoundBossChallenge|undefined;
 let bossChallengeFrames:BossEncounterInputFrame[]=[], bossChallengeFramesOverflowed=false, bossChallengeVerificationBusy=false, bossChallengeJumpPressed=false;
 const root=stage.root, sky=skyline(), world=new Container(), actors=new Container(), projectiles=new Container(), effects=new Container(), gates=new Graphics();
 const city=scenery();let props=city, chapterIndex=0, chapter=chapters[0], routes=chapter.routes;
 root.addChild(sky,world);world.addChild(props.root,gates,actors,projectiles,effects);
 function switchChapter(index:number){
  if(chapterIndex!==index){
   if(props!==city)props.root.destroy({children:true});else world.removeChild(city.root);
   props=index===0?city:interior(index);world.addChildAt(props.root,0);sky.visible=index===0;
  }
  chapterIndex=index;chapter=chapters[index];routes=chapter.routes;
 }
 const finalZone=()=>routes.length-1;
 const miniZone=()=>finalZone()-1;
 const isMini=()=>zone===miniZone();
 const encounterName=()=>isMini()?chapter.mini.name:chapter.boss;
 const attacks=()=>isMini()?chapter.mini.attacks:chapter.attacks;
 const attack=(pattern:number)=>attacks()[pattern];
 root.eventMode='static';root.hitArea=new Rectangle(0,0,W,H);
 const burger=makeBurger(), pizza=makePizza(), fries=makeFries(), shadow=new Graphics(), shieldArt=new Graphics();oval(shadow,0,1,37,7,0x392b44);shadow.alpha=.5;
 drawShieldVisual(shieldArt);
 actors.addChild(shadow,burger.root,pizza.root,fries.root);
 const gateText=new Text({text:'GO  →',style:{fontFamily:'Arial',fontWeight:'900',fontSize:18,fill:0xffe191,letterSpacing:2,stroke:{color:INK,width:5}}});gateText.anchor.set(.5);world.addChild(gateText);
 const cache=new Container(), cacheArt=new Graphics(), cacheLabel=new Text({text:'',style:{fontFamily:'Arial',fontWeight:'900',fontSize:15,fill:0xffe4a7,stroke:{color:INK,width:5}}});
 cacheLabel.anchor.set(.5);cacheLabel.y=-98;cache.addChild(cacheArt,cacheLabel);world.addChildAt(cache,world.getChildIndex(actors));
 let checkpoint:{x:number;score:number;coins:number;charge:number;kills:number;clock:number;hp:number}|undefined;
 const cacheAt=()=>routes[0].right-96;

 let landed:Surface|undefined, airJump=true, coyote=0, fallThrough:Surface|undefined;
 const roofRewards=new Container();world.addChildAt(roofRewards,world.getChildIndex(actors));
 let stashes:{g:Graphics,x:number,y:number}[]=[];
 const canClimb=()=>!bossChallengeMode&&chapterIndex===0&&x<routes[miniZone()].left;
 const validSurface=(surface:Surface)=>canClimb()&&x>=surface.left-6&&x<=surface.right+6;
 function clearPerch(){landed=undefined;airJump=true;coyote=0;fallThrough=undefined;}
 function prepareStashes(){
  for(const {g} of stashes)g.destroy();stashes=[];
  if(chapterIndex!==0||store.get().gameMode==='survival')return;
  for(let i=0;i<miniZone();i++){
   const r=routes[i], roof=citySurfaces.find(s=>s.roof&&s.left>r.left+134&&s.right<r.right-50);if(!roof)continue;
   const px=(roof.left+roof.right)/2, py=roof.y-33, g=new Graphics();
   for(const [a,b] of [[-12,8],[11,8],[0,-6]]){oval(g,a,b,10,11,0xffd262,2.6);line(g,[a,b-4,a,b+4],0xfff0af,2);}
   g.position.set(px,py);roofRewards.addChild(g);stashes.push({g,x:px,y:py});
  }
 }
 const foes:Enemy[]=[], shots:Shot[]=[], drops:Drop[]=[], puffs:Puff[]=[];
 const trails=new Graphics(), danger=new Graphics(), meteorTarget=new Graphics();
 world.addChildAt(meteorTarget,2);
 let meteor: {g:Graphics,x:number,t:number,powered:boolean,storm?:Graphics[]}|undefined;
 function clearMeteor(){meteor?.g.destroy();meteor?.storm?.forEach(piece=>piece.destroy());meteor=undefined;meteorTarget.clear();}
 let plateMarks:number[]=[], bossPhase=0, kills=0, victoryTimer=0, bossEncounterActive=false, bossEncounterTookDamage=false;
 world.addChildAt(danger,2);projectiles.addChild(trails);
 const held=new Map<string,Action>();let aim:{x:number,y:number}|undefined;
 let clock=0,camera=0,x=238,y=FLOOR,vy=0,facing=1,vx=0,fireCd=0,recoil=0,invul=0,dtDouble=0,dtRapid=0,dtShield=0,shake=0,zone=0,spawned=0,spawnTimer=0,cleared=false,cueTimer=0,grounded=true,jumpBuffer=0,shotLogged=false;
 let survivalWave=0,survivalScore=0,survivalKills=0,survivalDurationShown=-1,survivalWaveSize=0,survivalRunSerial=0;
 type SurvivalSession={id:number;token:Promise<string|null>;submissionStarted:boolean};
 let survivalSession:SurvivalSession|undefined;
 let fireBuffer=0, frenzy=0, radioTimer=0;
 const music=createMusic();
 const rule=()=>difficulty[store.get().difficulty];
 const survivalHealthScale=()=>store.get().gameMode==='survival'?Math.min(3,1+(survivalWave-1)*.12):1;
 const maxEnemy=(type:Mob)=>enemyHealth(type==='boss'?(isMini()?chapter.mini.hp:chapter.hp):stats[type].hp,rule().enemyHp*survivalHealthScale());
 let audio:AudioContext|undefined, shotSound:AudioBuffer|undefined;
 function burgerPop(powered:boolean,rapid:boolean){
  if(!audio||audio.state!=='running'||store.get().muted)return;
  if(!shotSound){
   const rate=audio.sampleRate, len=Math.round(rate*.108);
   shotSound=audio.createBuffer(1,len,rate);
   const samples=shotSound.getChannelData(0);
   let phase=0,filtered=0,previous=0;
   for(let i=0;i<len;i++){
    const t=i/rate;
    phase+=Math.PI*2*(132+554*Math.exp(-t*49))/rate;
    filtered+=(Math.random()*2-1-filtered)*.43;
    const crunch=(filtered-previous)*Math.exp(-t*112);previous=filtered;
    const body=(Math.sin(phase)+.26*Math.sin(phase*2))*Math.exp(-t*39);
    const snap=Math.sin(2*Math.PI*1350*t)*Math.exp(-t*166);
    samples[i]=(body*.63+crunch*.48+snap*.22)*Math.min(1,t*1700)*Math.min(1,(len-i)/160);
   }
  }
  const shot=audio.createBufferSource(),volume=audio.createGain();shot.buffer=shotSound;
  shot.playbackRate.value=(powered?.83:rapid?1.19:1)*(0.96+Math.random()*.08);
  volume.gain.value=rapid?.115:powered?.20:.17;
  shot.connect(volume);volume.connect(audio.destination);shot.start();
 }
 const warningVoices=new Set<OscillatorNode>();
 function sound(hz:number,end:number,dur:number,kind:OscillatorType='triangle',gain=.045,delay=0,warning=false){
  if(!audio || audio.state!=='running'||store.get().muted)return;
  const t=audio.currentTime+delay,o=audio.createOscillator(),g=audio.createGain();
  o.type=kind;o.frequency.setValueAtTime(hz,t);o.frequency.exponentialRampToValueAtTime(end,t+dur);
  g.gain.setValueAtTime(.001,t);g.gain.linearRampToValueAtTime(gain,t+.008);g.gain.exponentialRampToValueAtTime(.001,t+dur);
  o.connect(g);g.connect(audio.destination);o.onended=()=>{warningVoices.delete(o);o.disconnect();g.disconnect();};
  if(warning)warningVoices.add(o);
  o.start(t);o.stop(t+dur);
 }
 function stopBossWarning(){
  for(const voice of warningVoices)voice.stop();
  warningVoices.clear();
 }
 function playBossWarning(pattern:Attack){
  stopBossWarning();
  if(pattern==='shockwave'||pattern==='belt'||pattern==='pincer'){
   // Two low drum-like pulses announce the ground shockwave.
   sound(165,72,.17,'triangle',.12,0,true);
   sound(132,57,.20,'triangle',.15,.19,true);
  }else if(pattern==='charge'){
   // One rising buzzer winds up the charge.
   sound(165,510,.43,'sawtooth',.057,0,true);
   sound(170,525,.41,'triangle',.060,.02,true);
  }else if(pattern==='falling'||pattern==='sludge'){
   // Three descending metallic ticks announce the falling plates.
   [1170,910,675].forEach((hz,i)=>{
    sound(hz,hz*.94,.086,'triangle',.085,i*.138,true);
    sound(hz*2.74,hz*2.64,.043,'sine',.025,i*.138,true);
   });
  }else if(pattern==='spray')sound(330,620,.3,'triangle',.062,0,true);
 }
 function unlock(){try{audio??=new AudioContext();if(audio.state==='suspended')void audio.resume().catch(()=>{});}catch{/* optional sound */}}
 function notice(cue:string,seconds=2.3){cueTimer=seconds;store.patch({cue});}
 function radio(index:number){
  const text=dispatches[chapterIndex]?.[index];if(!text)return;
  relay(text);event('story_dispatch_shown',{chapter:chapterIndex+1,dispatch:index+1});
 }
 function relay(text:string){radioTimer=6.5;store.patch({radio:text});}
 function prepareObjective(){
  const g=cacheArt.clear(), rescue=chapterIndex<2;
  cache.position.set(cacheAt(),FLOOR);cacheLabel.text=objectives[chapterIndex].marker;
  oval(g,0,1,44,7,0x302438);box(g,-41,-76,82,72,8,0x61465f,4);
  box(g,-33,-67,66,57,5,rescue?0xefb26c:0x73ac9b,3);
  if(rescue){
   poly(g,[-20,-26,-14,-57,16,-57,21,-26],0xffdf87,3);oval(g,-8,-41,4,5,INK);oval(g,9,-41,4,5,INK);line(g,[-5,-31,4,-32],INK,2);
   for(let i=-28;i<=28;i+=14)line(g,[i,-61,i,-16],0x6b455b,3);
  }else{
   poly(g,[-13,-61,16,-61,16,-23,-14,-23],0xffe4a8,3);
   line(g,[-7,-51,8,-51,-6,-41,8,-41],0xa56972,2);
  }
  box(g,-12,-23,24,19,5,0xf0a96b,3);oval(g,0,-14,3,4,INK);
  cache.visible=true;cache.alpha=.68;
 }
 function followLedges(e:Enemy,dt:number, bound:number){
  if(e.hop){
   const h=e.hop;h.t=Math.min(1,h.t+dt/(h.surface?.roof ? .66 : .54));
   e.x=h.x0+(h.x1-h.x0)*h.t;
   e.y=h.y0+(h.y1-h.y0)*h.t-Math.sin(h.t*Math.PI)*(h.y1<h.y0?63:30);
   if(h.t>=1){e.perch=h.surface;e.hop=undefined;puff(e.x,e.y-2,0xe6aeaf,4,85);}
   return true;
  }
  if(chapterIndex!==0||e.type==='boss'||e.dash>0||e.warn>0)return false;
  const nearby=y<FLOOR-64&&x<routes[miniZone()].left&&Math.abs(x-e.x)<390;
  const target=nearby?citySurfaces.find(s=>x>=s.left-5&&x<=s.right+5&&Math.abs(s.y-y)<75):undefined;
  let destination:Surface|undefined;
  if(target&&target!==e.perch){
   destination=target;
   if(e.y-target.y>170)destination=citySurfaces.find(s=>!s.roof&&s.left<target.right&&s.right>target.left);
  }
  const slipping=e.perch&&(e.x<e.perch.left-6||e.x>e.perch.right+6);
  if(destination){
   const next=clamp(x,destination.left+13,Math.min(bound,destination.right-13));
   if(Math.abs(next-e.x)<172&&next>destination.left+5){
    e.hop={x0:e.x,y0:e.y,x1:next,y1:destination.y,t:0,surface:destination};
   }else if(slipping){e.hop={x0:e.x,y0:e.y,x1:e.x,y1:FLOOR,t:0};}
   else {e.x+=Math.sign(next-e.x)*stats[e.type].speed*1.35*dt;return true;}
  }else if(e.y<FLOOR-5&&((!target&&y>e.y+75)||slipping)){
   e.hop={x0:e.x,y0:e.y,x1:clamp(x,e.x-74,Math.min(bound,e.x+74)),y1:FLOOR,t:0};
  }
  if(!e.hop)return false;
  e.face=e.hop.x1>=e.x?1:-1;e.perch=undefined;
  puff(e.x,e.y-3,0xe7b6a1,4,68);
  if(e.hop.surface)event('combat_enemy_climbed',{enemy:e.type,surface:e.hop.surface.roof?'roof':'awning'});
  return true;
 }
 function setGate(){
  const g=gates.clear(), bx=routes[zone].right;
  if(zone===finalZone()){gateText.visible=false;return;}
  gateText.visible=true;gateText.text=cleared?'GO  →':zone===0&&store.get().objective==='collect'?'OBJECTIVE':'BLOCK '+String(zone+1).padStart(2,'0');gateText.position.set(bx,443);
  box(g,bx-50,427,100,31,8,cleared?0x368a72:0x43405c,3);
  if(!cleared){box(g,bx-30,467,60,18,4,0xf3b971,3);for(let i=-21;i<20;i+=14)line(g,[bx+i,482,bx+i+8,470],INK,3);for(const i of [-23,23])box(g,bx+i-3,484,6,27,2,0x604b64,2);}
 }
 function addEnemy(type:Mob,px:number,index:number,delay=0){
  const mini=type==='boss'&&isMini();
  const a=mini?monster((['kettle','treadmill','kettle','kettle','treadmill','dumbbell'] as const)[chapterIndex]):type==='boss'&&chapterIndex!==0?chapterBoss(chapterIndex):monster(type),bar=new Graphics(),sh=new Graphics(),guard=new Graphics();
  if(mini)a.body.scale.set(1.8);
  if(type==='boss'&&!mini)drawBossGuardVisual(guard);oval(sh,0,0,stats[type].w*.92,6,0x352941);sh.alpha=.56;
  a.root.addChildAt(guard,0);a.root.addChild(bar);actors.addChild(sh,a.root);
  const survivalTempo=store.get().gameMode==='survival'?Math.max(.55,1/(1+(survivalWave-1)*.035)):1;
  const e:Enemy={...a,bar,shadow:sh,type,x:px,y:FLOOR,hp:maxEnemy(type),wait:delay+(type==='boss'?1.9:1.15+index*.17)*rule().tempo*survivalTempo,warn:0,pattern:0,dash:0,face:-1,flash:0,recovery:0,orbit:0,windup:0,aimSlope:0,shotReady:false,guard};foes.push(e);paintEnemy(e);
 }
 function paintEnemy(e:Enemy){drawEnemyHealthBar(e.bar,stats[e.type].h,e.hp/maxEnemy(e.type),e.type==='boss');}
 const isPizza=()=>store.get().hero==='pizza';
 const isFries=()=>store.get().hero==='fries';
 const startingHealth=()=>heroes[store.get().hero].hp+rule().health;
 function finishReplay(outcome:ReplayOutcomeHint){
  if(!replayRecorder)return;
  lastCompletedReplay=replayRecorder.finish(simulationTick,outcome);replayRecorder=undefined;
 }
 function beginReplay(){
  if(replayRecorder)finishReplay('abandoned');
  lastCompletedReplay=undefined;simulationTick=0;
  const s=store.get();if(s.gameMode!=='campaign')return;
  const config:ReplayRunConfig={
   mode:'campaign',chapterIndex,hero:s.hero,difficulty:s.difficulty,weapon:s.weapon,
   arsenal:{power:s.arsenal.power,speed:s.arsenal.speed,range:s.arsenal.range},
   startingHealth:startingHealth(),initialAuto:s.auto,
  };
  let runId:string;
  try{runId=globalThis.crypto.randomUUID();}
  catch{runId='run-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,14);}
  replayRecorder=new ReplayRecorder(runId,config);
 }
 function replayTick(){return simulationTick+1;}
 function bossChallengeStatus(status:string,message:string,extra:Record<string,unknown>={}) {
  window.dispatchEvent(new CustomEvent('food-legends:boss-challenge-status',{detail:{status,message,...extra}}));
 }
 async function verifyBossChallengeRun(){
  const challenge=activeBossChallenge;
  if(!challenge||bossChallengeVerificationBusy)return;
  bossChallengeVerificationBusy=true;
  bossChallengeStatus('verifying','Boss defeated. Verifying the recorded challenge with the server…');
  if(bossChallengeFramesOverflowed||bossChallengeFrames.length===0){
   bossChallengeVerificationBusy=false;
   bossChallengeStatus('rejected','This run exceeded the supported replay length. Start a fresh challenge.');
   return;
  }
  const replay:BossEncounterReplay={
   version:BOSS_ENCOUNTER_REPLAY_VERSION,
   challenge:GIANT_BARBELL_CHALLENGE,
   frames:bossChallengeFrames.map(frame=>({...frame})),
  };
  try{
   const response=await fetch('/api/boss-challenge-verify',{
    method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',
    body:JSON.stringify({challengeToken:challenge.challengeToken,walletSignature:challenge.walletSignature,replay}),
   });
   const result=await response.json() as Record<string,unknown>;
   if(!response.ok)throw new Error(typeof result.error==='string'?result.error:'Challenge verification failed.');
   if(result.verified===true){
    activeBossChallenge=undefined;bossChallengeMode=false;
    bossChallengeStatus('verified','Verified Giant Barbell victory. The server accepted this wallet-bound run.',{result});
   }else{
    bossChallengeStatus('rejected','The server did not verify this run. You can retry with the same signed challenge.',{result});
   }
  }catch(error){
   const message=error instanceof Error?error.message:'Could not contact the challenge verifier.';
   const unavailable=message.includes('invalid_or_expired_challenge')||message.includes('challenge_already_used');
   bossChallengeStatus(unavailable?'expired':'error',message);
  }finally{bossChallengeVerificationBusy=false;}
 }
 function recordControl(action:Action,down:boolean,source:string){
  if(action==='left'||action==='right'||action==='jump'||action==='fire'){
   replayRecorder?.recordControl(replayTick(),action as ReplayControlAction,down,source);
  }
 }
 function setSurvivalSubmission(id:number,status:AppState['survival']['submissionStatus'],message:string){
  if(survivalSession?.id===id){const survival=store.get().survival;store.patch({survival:{...survival,submissionStatus:status,submissionMessage:message}});}
 }
 function beginSurvivalSession(){
  const session:SurvivalSession={id:++survivalRunSerial,token:Promise.resolve(null),submissionStarted:false};survivalSession=session;
  store.patch({survival:{wave:0,score:0,enemiesDefeated:0,duration:0,submissionStatus:'requesting',submissionMessage:'Requesting RUN score token…'}});
  session.token=requestSurvivalScoreToken().then(({token})=>{setSurvivalSubmission(session.id,'idle','Score token ready.');return token;}).catch(error=>{const message=error instanceof Error?error.message:'RUN score token request failed.';setSurvivalSubmission(session.id,'unavailable',message);return null;});
 }
 function startSurvivalWave(wave:number){
  survivalWave=wave;survivalWaveSize=Math.min(30,4+wave);spawned=0;spawnTimer=.45;cleared=false;
  store.patch({survival:{...store.get().survival,wave,score:survivalScore,enemiesDefeated:survivalKills,duration:Math.floor(clock)}});
  notice(`WAVE ${wave} · ${survivalWaveSize} ENEMIES`,1.8);
 }
 function submitEndedSurvivalRun(){
  const session=survivalSession;if(!session||session.submissionStarted)return;session.submissionStarted=true;
  const result={score:survivalScore,duration:Math.max(1,Math.floor(clock)),wave:survivalWave,enemiesDefeated:survivalKills};
  setSurvivalSubmission(session.id,'submitting','Submitting score to RUN…');
  void session.token.then(async token=>{
   if(!token)throw new Error('No RUN score token; this run was not submitted.');
   const response=await submitSurvivalScore(token,result.score,result.duration,result.wave,result.enemiesDefeated);
   if(response.accepted)setSurvivalSubmission(session.id,'submitted',response.rank==null?'Score accepted by RUN.':`Score accepted · rank #${response.rank}.`);
   else setSurvivalSubmission(session.id,'rejected',response.reason||'RUN did not accept this score.');
  }).catch(error=>setSurvivalSubmission(session.id,'unavailable',error instanceof Error?error.message:'RUN score submission failed.'));
 }
 function emptyArena(){
  for(const e of foes.splice(0)){e.root.destroy({children:true});e.shadow.destroy();}
  for(const b of shots.splice(0))b.g.destroy();for(const d of drops.splice(0))d.root.destroy({children:true});for(const p of puffs.splice(0))p.g.destroy({children:true});
  clearMeteor();danger.clear();trails.clear();
 }
 function reset(playing:boolean,index=chapterIndex){
  fixedStep.reset();
  const isSurvival=store.get().gameMode==='survival';
  const isBossChallenge=bossChallengeMode&&Boolean(activeBossChallenge);
  switchChapter(index);
  if(isBossChallenge)routes=[{left:140,right:1012,wave:['boss']}];
  emptyArena();checkpoint=undefined;clearPerch();if(!isBossChallenge){prepareObjective();prepareStashes();}
  x=isSurvival?routes[finalZone()].left+180:isBossChallenge?250:238;y=FLOOR;vy=0;vx=0;facing=1;camera=0;zone=isSurvival||isBossChallenge?finalZone():0;spawned=0;spawnTimer=0;cleared=false;clock=0;fireCd=0;recoil=0;invul=0;dtDouble=0;dtRapid=0;dtShield=0;shake=0;grounded=true;jumpBuffer=0;cueTimer=0;shotLogged=false;fireBuffer=0;frenzy=0;radioTimer=0;
  clearMeteor();plateMarks=[];bossPhase=0;kills=0;victoryTimer=0;bossEncounterActive=false;bossEncounterTookDamage=false;
  survivalWave=0;survivalScore=0;survivalKills=0;survivalDurationShown=-1;survivalSession=undefined;
  world.position.set(0);sky.x=0;held.clear();aim=undefined;
  store.patch({score:0,hp:startingHealth(),coins:0,charge:0,chapter:chapterIndex,zone,mode:playing?'play':'ready',stopped:false,boss:-1,bossPhase:0,bossWarning:'',bossGuard:false,kills:0,runSeconds:0,powers:'',cue:'',radio:'',objective:'defend',checkpoint:false,elevated:false,survival:{wave:0,score:0,enemiesDefeated:0,duration:0,submissionStatus:'idle',submissionMessage:''}});
  if(isBossChallenge){
   addEnemy('boss',892,0);spawned=1;bossPhase=1;bossEncounterActive=true;bossEncounterTookDamage=false;
   setGate();store.patch({boss:1,bossPhase:1,objective:'defend'});
   bossChallengeFrames=[];bossChallengeFramesOverflowed=false;bossChallengeVerificationBusy=false;bossChallengeJumpPressed=false;
   if(playing){event('combat_boss_encountered',{chapter:1,boss:'Giant Barbell',challenge:true});notice('GIANT BARBELL CHALLENGE');}
  }else if(isSurvival){setGate();if(playing){beginSurvivalSession();startSurvivalWave(1);event('survival_run_started',{hero:store.get().hero,weapon:store.get().weapon,difficulty:store.get().difficulty});notice('SURVIVE THE WAVES');}}
  else{addEnemy(routes[0].wave[0],740,0,1.3);addEnemy(routes[0].wave[1],856,1,1.3);spawned=2;spawnTimer=1.7;setGate();if(playing){event('level_started',{level:chapterIndex+1,hero:store.get().hero,weapon:store.get().weapon,difficulty:store.get().difficulty});notice(chapterIndex===0?'TAP JUMP TWICE TO REACH ROOFTOPS':'CLEAR THE BLOCK');relay(objectives[chapterIndex].hint);}}
  if(playing){if(isBossChallenge){lastCompletedReplay=undefined;simulationTick=0;}else beginReplay();}else finishReplay('abandoned');
 }
 function retryCheckpoint(){
  if(!checkpoint||store.get().mode!=='lost')return;
  fixedStep.reset();
  const cp=checkpoint;
  emptyArena();clearInput();cache.visible=false;clearPerch();
  zone=finalZone();x=cp.x;y=FLOOR;vx=0;vy=0;facing=1;grounded=true;
  spawned=0;spawnTimer=.4;cleared=false;clock=cp.clock;fireCd=0;recoil=0;invul=1.1;dtDouble=0;dtRapid=0;dtShield=0;shake=0;frenzy=0;radioTimer=0;bossPhase=1;plateMarks=[];kills=cp.kills;victoryTimer=0;shotLogged=false;
  bossEncounterActive=true;bossEncounterTookDamage=false;
  camera=clamp(x-365,0,routes[zone].right-W+70);world.x=-camera;
  store.patch({mode:'play',stopped:false,zone,boss:1,bossPhase:1,bossWarning:'',bossGuard:false,hp:cp.hp,score:cp.score,kills,coins:cp.coins,charge:cp.charge,powers:'',radio:'',elevated:false});
  setGate();notice('BOSS RETRY · '+encounterName().toUpperCase());
  event('campaign_checkpoint_retried',{chapter:chapterIndex+1,difficulty:store.get().difficulty});
 }
 function pickup(kind:DropKind,nx:number,ny:number,velocity=0){
  const c=kind==='coin'?createFoodCoinVisual():new Container();
  if(kind!=='coin'){const g=new Graphics();c.addChild(g);poly(g,[0,-20,19,-9,19,10,0,20,-19,10,-19,-9],tint[kind],3);const st=new Text({text:({double:'×2',rapid:'ϟ',health:'+',shield:'S'})[kind],style:{fontFamily:'Arial',fill:INK,fontWeight:'900',fontSize:kind==='double'?19:24}});st.anchor.set(.5);c.addChild(st);}
  c.position.set(nx,ny);projectiles.addChild(c);drops.push({root:c,x:nx,y:ny,dx:velocity,dy:-210,age:0,kind});
 }
 function puff(nx:number,ny:number,c:number,n:number,force=130){
  spawnFeedbackPuff(effects,puffs,nx,ny,c,n,force);
 }
 function flashMuzzle(nx:number,ny:number,heading:number,dy:number,powered:boolean){
  spawnMuzzleFlashVisual(effects,puffs,nx,ny,heading,dy,powered);
 }
 function ring(nx:number,ny:number,c:number,r:number,life:number){spawnFeedbackRing(effects,puffs,nx,ny,c,r,life);}
 function say(text:string,nx:number,ny:number,c=0xffe1a2){spawnFeedbackText(effects,puffs,text,nx,ny,c);}
 function finish(win:boolean){
  finishReplay(win?'chapter_complete':'player_lost');
  held.clear();aim=undefined;clearMeteor();danger.clear();music.stop();
  if(store.get().gameMode==='survival'){
   const duration=Math.floor(clock);store.patch({mode:'lost',stopped:false,cue:'',radio:'',bossWarning:'',bossGuard:false,kills:survivalKills,runSeconds:duration,survival:{...store.get().survival,score:survivalScore,enemiesDefeated:survivalKills,duration}});
   event('survival_run_ended',{score:survivalScore,wave:survivalWave,enemiesDefeated:survivalKills,duration});submitEndedSurvivalRun();
   sound(190,48,.44,'triangle',.09);return;
  }
  if(bossChallengeMode&&activeBossChallenge){
   store.patch({mode:'lost',stopped:false,cue:'',radio:'',bossWarning:'',bossGuard:false,kills:0,runSeconds:Math.floor(clock)});
   bossChallengeStatus('lost','You were defeated. Retry the same signed Giant Barbell challenge from the wallet control.');
   sound(190,48,.44,'triangle',.09);return;
  }
  if(win){
   const beforeAchievements=store.get();
   const achievementProgress=recordChapterCompletion(beforeAchievements.achievementProgress,chapterIndex,beforeAchievements.difficulty);
   if(achievementProgress!==beforeAchievements.achievementProgress){store.patch({achievementProgress});progressChanged(true);}
   const s=store.get();
   const unlockedChapter=Math.min(chapters.length-1,Math.max(s.unlockedChapter,chapterIndex+1));
   if(unlockedChapter>s.unlockedChapter){store.patch({unlockedChapter});event('campaign_chapter_unlocked',{chapter:chapterIndex+2});}
   if(unlockedChapter>s.unlockedChapter)progressChanged(true);else flushProgress();
  }else flushProgress();
  const {score,coins}=store.get(),runSeconds=Math.floor(clock);event(win?'level_completed':'game_over',{score,coins,kills,runSeconds,difficulty:store.get().difficulty,chapter:chapterIndex+1,zone:zone+1});store.patch({mode:win?'won':'lost',stopped:false,cue:'',radio:'',bossWarning:'',bossGuard:false,kills,runSeconds});
  if(win)sound(420,1120,.46,'sine',.09);else sound(190,48,.44,'triangle',.09);
 }
 function hurtEnemy(e:Enemy,damage:number,impactX=e.x,impactY=e.y-stats[e.type].h*.49,preResolvedHit?:ReturnType<typeof resolveEnemyHit>){
  if(store.get().gameMode==='survival'&&store.get().mode!=='play')return;
  if(e.type==='boss'&&x<routes[zone].left+2)return;
  const hit=preResolvedHit??(e.type==='boss'
   ?resolveBossHit({
     source:{type:'direct'},target:{x:e.x,y:e.y,width:stats.boss.w,height:stats.boss.h},
     health:e.hp,damage,isMiniBoss:isMini(),difficulty:store.get().difficulty,
     recovery:e.recovery,phase:bossPhase,phaseTransitionThreshold:maxEnemy(e.type)*.5,
    }).hit
   :resolveEnemyHit({
     health:e.hp,damage,isBoss:false,isMiniBoss:false,
     difficulty:store.get().difficulty,recovery:e.recovery,phase:bossPhase,
     phaseTransitionThreshold:maxEnemy(e.type)*.5,
    }));
  if(!hit)return;
  damage=hit.appliedDamage;
  const guardedHit=hit.guarded;
  const hitStyle=enemyHitStyle(e.type==='boss',guardedHit);
  e.hp=hit.health;e.flash=hitStyle.flashDuration;e.body.tint=hitStyle.tint;paintEnemy(e);
  puff(impactX,impactY,hitStyle.particleColor,hitStyle.particleCount,hitStyle.particleForce);
  if(e.type==='boss')ring(impactX,impactY,hitStyle.ringColor,hitStyle.ringRadius,hitStyle.ringLife);
  sound(205,90,.075,'triangle',.034);
  if(e.type==='boss'){
   if(hit.phaseChanged){
    bossPhase=hit.phase;e.warn=0;e.dash=0;e.wait=1.12;e.recovery=.9;e.pattern=attacks().length-1;
    store.patch({bossPhase,bossWarning:''});
    event('combat_boss_phase_changed',{phase:2});notice('PHASE 2  ·  '+chapter.phase,2.1);relay(radioBoss[chapterIndex][2]);
    ring(e.x,e.y-68,0xffad84,103,.68);sound(75,185,.44,'triangle',.09);
   }
   store.patch({boss:Math.max(0,e.hp)/maxEnemy(e.type)});
  }
  if(e.hp>0)return;
  const points=e.type==='boss'&&isMini()?620:stats[e.type].points;const score=store.get().score+points;kills++;
  if(store.get().gameMode==='survival'){survivalScore+=points;survivalKills++;store.patch({score:survivalScore,kills,charge:Math.min(3,store.get().charge+1),survival:{...store.get().survival,score:survivalScore,enemiesDefeated:survivalKills}});}
  else store.patch({score,kills});
  event('combat_enemy_defeated',{enemy:e.type,score:store.get().score});event('score_changed',{score:store.get().score});
  if(store.get().gameMode!=='survival'){const n=e.type==='boss'?(isMini()?5:9):3;for(let i=0;i<n;i++)pickup('coin',e.x,e.y-33,(i-(n-1)/2)*(e.type==='boss'?47:112));}
  const before=foes.indexOf(e);foes.splice(before,1);e.shadow.destroy();e.guard.visible=false;
  const life=.34;effects.addChild(e.root);puffs.push({g:e.root,x:e.x,y:e.y,dx:e.face*-65,dy:-105,life,max:life,spin:e.face*-3});
  ring(e.x,e.y-32,stats[e.type].tint,e.type==='boss'?120:40,.36);puff(e.x,e.y-31,stats[e.type].tint,e.type==='boss'?30:16,220);say('+'+points,e.x,e.y-stats[e.type].h-19);shake=e.type==='boss'?15:5;sound(280,59,.2,'sawtooth',.029);
  if(e.type==='boss'){
   plateMarks=[];for(const b of shots)if(b.enemy)b.ttl=0;
   if(isMini()){
    cleared=true;setGate();store.patch({boss:-1,bossPhase:0,bossWarning:'',bossGuard:false});
    pickup('health',e.x+20,FLOOR-25,35);pickup('shield',e.x-24,FLOOR-25,-40);
    event('combat_miniboss_defeated',{chapter:chapterIndex+1,boss:chapter.mini.name});notice('MINIBOSS DOWN · BOSS GATE OPEN',3.7);
   }else{
    finishReplay('boss_defeated');
    if(bossChallengeMode&&activeBossChallenge){
     bossEncounterActive=false;victoryTimer=0;
     store.patch({boss:0,bossWarning:'',bossGuard:false,mode:'won'});
     notice('BOSS DOWN · VERIFYING RUN',2);
     void verifyBossChallengeRun();
     return;
    }
    const s=store.get(),achievementProgress=recordMainBossVictory(s.achievementProgress,bossEncounterActive&&!bossEncounterTookDamage);
    if(achievementProgress!==s.achievementProgress){store.patch({achievementProgress});progressChanged(true);}
    bossEncounterActive=false;victoryTimer=1.55;store.patch({bossWarning:'',bossGuard:false});notice(chapter.boss.toUpperCase()+' DOWN!',1.55);
   }
   return;
  }
  if(store.get().gameMode==='survival'){
   // Survival wave transitions are advanced by the scene's normal ticker.
  }else if(!foes.length && spawned>=routes[zone].wave.length){
    pickup((['double','rapid','shield'] as const)[zone]??'health',e.x+42,FLOOR-33,38);
    if(zone>=1)pickup('health',e.x-30,FLOOR-33,-70);
    event('level_block_cleared',{block:zone+1});
    if(zone===0&&store.get().objective!=='done'){
     store.patch({objective:'collect'});cache.alpha=1;
     notice(objectives[chapterIndex].item.toUpperCase()+' · HEAD RIGHT',3.8);
     event('campaign_objective_ready',{chapter:chapterIndex+1});
    }else{cleared=true;notice('BLOCK CLEAR  ·  HEAD RIGHT',3.8);}
    setGate();
  }else if((store.get().score%5===0) && (store.get().hp<70) && !drops.some(d=>d.kind==='health'))pickup('health',e.x+24,FLOOR-34,48);
 }
 function hurt(damage:number){
  if(invul>0||store.get().mode!=='play')return;
  if(dtShield>0){invul=.35;puff(x,y-45,0x9affea,7);ring(x,y-42,0x91ffda,52,.3);event('combat_shield_blocked',{damage});return;}
  const survivalDamageScale=store.get().gameMode==='survival'?Math.min(2.4,1+(survivalWave-1)*.055):1;
  damage=receivedDamage(damage,rule().damage*survivalDamageScale);
  const previousHp=store.get().hp,hp=Math.max(0,previousHp-damage);
  if(bossEncounterActive&&hp<previousHp)bossEncounterTookDamage=true;
  store.patch({hp});event('combat_burger_hit',{hp,damage});invul=1.05;shake=11;puff(x,y-41,0xff8f74,14);say('−'+damage,x,y-64,0xff9875);sound(120,44,.2,'sawtooth',.048);if(!hp)finish(false);
 }
 function bullet(nx:number,ny:number,dx:number,dy:number,damage:number,enemy=false,r=10,weapon:Weapon='standard',lifetime?:number){
  const g=enemy?new Graphics():isPizza()?pizzaSlice():isFries()?fry():miniBurger();
  if(enemy){oval(g,0,0,r,r*.84,0xff8d78,2.5);oval(g,0,0,r*.57,r*.46,0xffd487);line(g,[-r*.55,1,r*.64,-2],0xfff4bd,2);}
  if(!enemy&&weapon==='spread')g.scale.set(.74);
  if(!enemy&&weapon==='launcher'){g.scale.set(1.28,.87);g.rotation=Math.atan2(dy,dx);}
  const life=lifetime??(enemy?2.8:1.4*reachBonus(store.get().arsenal)*weapons[weapon].reach);
  projectiles.addChild(g);g.position.set(nx,ny);shots.push({g,x:nx,y:ny,dx,dy,damage,ttl:life,life,weapon,r,enemy,hits:!enemy&&isPizza()?new Set<Enemy>():undefined});
 }
 function blast():boolean{
  const {charge,hero}=store.get();event('combat_special_pressed',{charge,hero});
  if(meteor||frenzy>0)return false;
  if(isFries()){
   if(charge<3){notice('COLLECT 3 COINS TO CHARGE FRENZY',1.55);return false;}
   store.patch({charge:0});frenzy=5;fireCd=0;notice('FRY FRENZY!',1.35);ring(x,y-42,0xffdc72,65,.42);sound(300,940,.29,'triangle',.085);event('combat_frenzy_fired');return true;
  }
  const storm=isPizza();
  if(charge<3){notice(storm?'COLLECT 3 COINS TO CHARGE STORM':'COLLECT 3 COINS TO CHARGE METEOR',1.55);return false;}
  const route=routes[zone], target=foes.filter(e=>Math.abs(e.x-x)<400).sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x))[0];
  const bx=clamp(target?.x??x+facing*150,route.left+55,route.right-30), g=storm?pizzaSlice():miniBurger();
  g.scale.set(storm?4:6);g.position.set(bx-140,80);effects.addChild(g);
  const sides=storm?[-1,1].map(dir=>{const piece=pizzaSlice();piece.scale.set(3);piece.position.set(bx+dir*125,82);effects.addChild(piece);return piece;}):undefined;
  meteor={g,x:bx,t:0,powered:dtDouble>0,storm:sides};store.patch({charge:0});event(storm?'combat_storm_fired':'combat_meteor_fired');
  sound(storm?510:255,75,.42,'triangle',.065);notice(storm?'PIZZA STORM INCOMING!':'BURGER METEOR INCOMING!',.6);
  return true;
 }
 function stepMeteor(dt:number){
  if(!meteor)return;
  const m=meteor;m.t+=dt;const f=updateFallingSpecialVisual(m,meteorTarget,FLOOR,m.t);
  if(f<1)return;
  clearMeteor();shake=16;
  sound(87,33,.42,'sawtooth',.085);spawnFallingSpecialImpactVisual(m,FLOOR,effects,puffs);
  for(const e of [...foes])if(Math.abs(e.x-m.x)<(m.storm?355:295))hurtEnemy(e,m.storm?(m.powered?128:86):(m.powered?150:100));
  for(const b of shots)if(b.enemy&&Math.abs(b.x-m.x)<310)b.ttl=0;
 }
 function act(a:Action,down:boolean,source:string){
  if(!down){const previous=held.get(source);if(previous)recordControl(previous,false,source);held.delete(source);return;}
  const s=store.get(); if(s.paused||s.shopOpen)return;unlock();
  if(a==='mute'){store.patch({muted:!s.muted});event('audio_toggled',{muted:!s.muted});return;}
  if(a==='pause'){if(s.mode==='play'){clearInput();store.patch({stopped:!s.stopped});event(s.stopped?'menu_resumed':'menu_paused');}return;}
  if(a==='crew'&&(s.mode==='lost'||s.mode==='won')){event('menu_crew_returned');if(bossChallengeMode){bossChallengeMode=false;activeBossChallenge=undefined;bossChallengeFrames=[];}if(s.gameMode==='survival')store.patch({gameMode:'campaign'});reset(false);return;}
  if(a==='survival'&&s.mode==='ready'){store.patch({gameMode:'survival'});reset(true);return;}
  if(a==='chapter'){
   const index=Number(source);
   if(s.mode==='ready'&&Number.isInteger(index)&&index>=0&&index<chapters.length&&index<=s.unlockedChapter){event('campaign_chapter_selected',{chapter:index+1});reset(false,index);}return;
  }
  if(a==='next'){
   if(s.mode==='won'&&chapterIndex<chapters.length-1){event('campaign_chapter_continued',{chapter:chapterIndex+2});reset(false,chapterIndex+1);}return;
  }
  if(s.stopped)return;
  if(a==='checkpoint'){retryCheckpoint();return;}
  if(a==='start'){if(s.mode!=='play'){if(s.gameMode==='survival')event('survival_run_retried');else event(s.mode==='ready'?'menu_start':'menu_retry');reset(true);}return;}
  if(s.mode==='lost'||s.mode==='won')return;
  if(s.mode==='ready'){if(a==='drop')return;reset(true);}
  if(a==='auto'){const auto=!store.get().auto;store.patch({auto});replayRecorder?.recordAuto(replayTick(),auto);event('combat_autofire_toggled',{enabled:auto});return;}
  if(a==='blast'){if(!bossChallengeMode&&blast())replayRecorder?.recordAction(replayTick(),'blast');return;}
  if(a==='drop'){
   if(landed){fallThrough=landed;landed=undefined;grounded=false;coyote=0;vy=70;y+=3;store.patch({elevated:false});replayRecorder?.recordAction(replayTick(),'drop');event('control_platform_dropped');}
   return;
  }
  held.set(source,a);recordControl(a,true,source);
  if(a==='jump'){jumpBuffer=bossChallengeMode?.12:.16;if(bossChallengeMode)bossChallengeJumpPressed=true;event('control_jump_pressed');}
  else if(a==='fire'){fireBuffer=.24;event('control_fire_pressed',{source:source.startsWith('mouse')?'mouse':source.startsWith('touch')?'touch':'keyboard'});}
  else event('control_move_pressed',{direction:a});
 }
 receiver=act;
 const clearInput=()=>{if(held.size||aim||jumpBuffer>0||fireBuffer>0)replayRecorder?.recordClear(replayTick());held.clear();aim=undefined;jumpBuffer=0;fireBuffer=0;bossChallengeJumpPressed=false;};
 const keydown=(e:KeyboardEvent)=>{if(store.get().shopOpen)return;const a=binds[e.code];if(!a||e.altKey||e.ctrlKey||e.metaKey||(e.target instanceof HTMLButtonElement && (e.code==='Space'||e.code==='Enter')))return;e.preventDefault();if(!e.repeat)act(a,true,e.code);};
 const keyup=(e:KeyboardEvent)=>{const a=binds[e.code];if(a)act(a,false,e.code);};
 const point=(e:FederatedPointerEvent)=>{const p=root.toLocal(e.global);return {x:p.x+camera,y:p.y};};
 const updateMouseAim=(e:FederatedPointerEvent)=>{if(bossChallengeMode||!held.has('mouse'))return;aim=point(e);replayRecorder?.recordAim(replayTick(),aim.x,aim.y);};
 root.on('pointerdown',(e:FederatedPointerEvent)=>{if(e.pointerType==='mouse'&&e.button===0){act('fire',true,'mouse');updateMouseAim(e);}});
 root.on('globalpointermove',updateMouseAim);
 const releaseMouse=()=>{act('fire',false,'mouse');if(fireBuffer<=0)aim=undefined;};
 root.on('pointerupoutside',releaseMouse).on('pointerup',releaseMouse).on('pointercancel',releaseMouse);
 window.addEventListener('keydown',keydown);window.addEventListener('keyup',keyup);window.addEventListener('blur',clearInput);window.addEventListener('pointerup',releaseMouse);
 const unsub=store.subscribe(()=>{
  const s=store.get();
  if(s.paused||s.stopped||s.shopOpen)clearInput();
  if(s.paused||s.stopped||s.muted||!s.music||s.mode!=='play')music.stop();
  if(s.paused||s.stopped||s.muted||!s.bossWarning)stopBossWarning();
 });
 const startBossChallenge=(event:Event)=>{
  const detail=(event as CustomEvent<Record<string,unknown>>).detail;
  if(!detail||typeof detail.challengeId!=='string'||typeof detail.challengeToken!=='string'
   ||detail.challengeToken.length>4096||typeof detail.walletAddress!=='string'
   ||typeof detail.walletSignature!=='string'||!/^0x[0-9a-fA-F]{130}$/.test(detail.walletSignature))return;
  if(replayRecorder)finishReplay('abandoned');
  activeBossChallenge={
   challengeId:detail.challengeId,challengeToken:detail.challengeToken,
   walletAddress:detail.walletAddress.toLowerCase(),walletSignature:detail.walletSignature,
  };
  bossChallengeMode=true;
  store.patch({gameMode:'campaign',hero:'burger',difficulty:'arcade',weapon:'standard',arsenal:emptyArsenal,auto:false,paused:false,stopped:false});
  bossChallengeStatus('starting','Starting the fixed Burger / Standard / Arcade Giant Barbell challenge.');
  reset(true,0);
 };
 window.addEventListener('food-legends:boss-challenge-start',startBossChallenge);
 reset(false);
 function tick(t:Ticker){
  const s=store.get();
  if(s.paused||s.stopped){fixedStep.reset();return;}
  fixedStep.advance(t.deltaMS/1000,step);
 }
 function step(dt:number){
  const s=store.get();if(s.paused||s.stopped)return;
  simulationTick++;
  music.tick(audio,s.mode==='play'&&!s.muted&&s.music?(s.boss>0?6:chapterIndex):-1);
  clock+=dt;
  if(s.mode==='play'){
   const move=Number([...held.values()].includes('right'))-Number([...held.values()].includes('left'));
   if(bossChallengeMode&&activeBossChallenge){
    if(bossChallengeFrames.length<BOSS_ENCOUNTER_MAX_TICKS){
     bossChallengeFrames.push({move:move as -1|0|1,jump:bossChallengeJumpPressed||[...held.values()].includes('jump'),fire:s.auto||[...held.values()].includes('fire')||fireBuffer>dt});
     bossChallengeJumpPressed=false;
    }else bossChallengeFramesOverflowed=true;
   }
   const route=routes[zone];const current=route;const last=zone===finalZone();
   if(move)facing=move;
   const heroSpeedOffset=isPizza()?-18:isFries()?35:0;
   const horizontal=advancePlayerHorizontal({
    x,velocity:vx,direction:move,grounded,deltaSeconds:dt,
    groundSpeed:325+heroSpeedOffset,airSpeed:303+heroSpeedOffset,
    minX:routes[0].left,maxX:route.right+(cleared?30:0),
   });
   x=horizontal.x;vx=horizontal.velocity;
   if(s.gameMode==='survival'){
    if(s.zone!==zone)store.patch({zone});
    const duration=Math.floor(clock);if(duration!==survivalDurationShown){survivalDurationShown=duration;store.patch({runSeconds:duration,survival:{...store.get().survival,duration}});}
    spawnTimer-=dt;
    if(spawnTimer<=0&&spawned<survivalWaveSize){
     const types:Mob[]=['dumbbell','kettle','treadmill'];const type=types[(spawned+survivalWave-1)%types.length];
     const px=clamp(x+330+(spawned%3)*42,route.left+36,route.right-42);addEnemy(type,px,spawned,0);spawned++;
     spawnTimer=Math.max(.36,1.05-survivalWave*.035);
    }else if(spawned>=survivalWaveSize&&foes.length===0)startSurvivalWave(survivalWave+1);
   }else{
    const shownZone=routes.findIndex((r,i)=>i<=zone&&x<r.right+12);
    const district=shownZone===-1?zone:shownZone;
    if(s.zone!==district){store.patch({zone:district});if(district<zone)event('level_backtracked',{chapter:chapterIndex+1,block:district+1});}
    if(zone===0&&s.objective==='collect'&&x>=cacheAt()-36&&y>=FLOOR-65){
     const item=objectives[chapterIndex];
     cleared=true;cache.visible=false;store.patch({objective:'done',hp:Math.min(startingHealth(),s.hp+18),score:s.score+150});
     setGate();notice(item.done.toUpperCase()+' · +18 HEALTH',2.6);relay(item.line);
     puff(cacheAt(),FLOOR-46,0xffd878,15,165);ring(cacheAt(),FLOOR-39,0xffdb84,48,.4);sound(420,830,.24,'triangle',.073);
     event('campaign_objective_completed',{chapter:chapterIndex+1,objective:item.marker});event('score_changed',{score:s.score+150});
    }
    if(cleared&&!last&&x>=route.right+12){
     zone++;cleared=false;spawned=0;spawnTimer=.05;setGate();const bossRoom=zone>=miniZone();store.patch({zone,boss:bossRoom?1:-1});event('level_block_entered',{block:zone+1,chapter:chapterIndex+1});notice(bossRoom?(isMini()?'MINIBOSS · ':'BOSS FIGHT · ')+encounterName().toUpperCase():'NEW BLOCK · '+chapter.zones[zone].toUpperCase());
     if(zone===1&&radioTimer<=0)radio(zone);else if(zone===miniZone())relay(radioBoss[chapterIndex][0]);else if(zone===finalZone())relay(radioBoss[chapterIndex][1]);
     if(bossRoom){bossPhase=1;store.patch({hp:Math.min(startingHealth(),s.hp+(isMini()?13:15)),bossPhase});event(isMini()?'combat_miniboss_encountered':'combat_boss_encountered',{chapter:chapterIndex+1,boss:encounterName()});
      if(!isMini()){
       bossEncounterActive=true;bossEncounterTookDamage=false;
       const live=store.get(), floor=live.difficulty==='story'?1:live.difficulty==='hard'?.5:.65;
       checkpoint={x,score:live.score,coins:live.coins,charge:live.charge,kills,clock,hp:Math.max(live.hp,Math.ceil(startingHealth()*floor))};
       store.patch({checkpoint:true});notice('CHECKPOINT · '+encounterName().toUpperCase(),2.3);
       event('campaign_checkpoint_reached',{chapter:chapterIndex+1});
      }
     }
    }
    spawnTimer-=dt;
    if(spawnTimer<=0&&spawned<current.wave.length){const k=current.wave[spawned];const px=clamp(Math.max(x+(k==='boss'?520:350),current.right-145)+(spawned%2)*75,current.left+210,current.right-42);addEnemy(k,px,spawned,k==='boss'?1:0);spawned++;spawnTimer=zone===0?1.5:zone===1?1.32:1.08;}
   }
   if(landed&&!validSurface(landed)){landed=undefined;grounded=false;coyote=.09;store.patch({elevated:false});}
   const jump=resolvePlayerJump({jumpBuffer,grounded,coyote,airJump},dt,canClimb());
   jumpBuffer=jump.jumpBuffer;coyote=jump.coyote;
   if(jump.jumped){
    const second=jump.second;
    if(landed){landed=undefined;store.patch({elevated:false});}
    grounded=jump.grounded;airJump=jump.airJump;vy=jump.velocity;
    puff(x,y-2,second?0xffdb74:0xfbc9a2,second?9:6,second?126:78);
    if(second)ring(x,y-10,0xffdf8c,29,.22);
    sound(second?340:180,second?690:385,.12,'triangle',.05);
    event(second?'control_double_jumped':'combat_burger_jumped');
   }
   if(!grounded){
    const vertical=advancePlayerGravity(y,vy,dt);const beforeY=vertical.previousY;y=vertical.y;vy=vertical.velocity;
    if(fallThrough&&y>fallThrough.y+14)fallThrough=undefined;
    if(vy>=0){
     let surface:Surface|undefined;
     if(canClimb())for(const s of citySurfaces){
      if(s!==fallThrough&&beforeY<=s.y&&y>=s.y&&validSurface(s)&&(!surface||s.y<surface.y))surface=s;
     }
     if(surface||y>=FLOOR){
      landed=surface;y=surface?.y??FLOOR;vy=0;grounded=true;airJump=true;fallThrough=undefined;puff(x,y-1,0xf2bf9d,4,65);
      if(surface){store.patch({elevated:true});event('traversal_ledge_landed',{type:surface.roof?'roof':'awning'});}
     }
    }
   }
   for(let i=stashes.length-1;i>=0;i--){
    const stash=stashes[i];stash.g.y=stash.y+Math.sin(clock*4)*4;
    if(Math.abs(x-stash.x)>31||Math.abs(y-35-stash.y)>38)continue;
    const live=store.get(),score=live.score+150;store.patch({bank:live.bank+3,coins:live.coins+3,charge:Math.min(3,live.charge+3),score});
    progressChanged();stash.g.destroy();stashes.splice(i,1);
    say('ROOF BONUS · +3 COINS',x,y-86);puff(stash.x,stash.y,0xffdb74,12,130);sound(500,1120,.2,'sine',.08);
    event('pickup_roof_stash_collected',{block:zone+1});event('score_changed',{score});
   }
   dtDouble=Math.max(0,dtDouble-dt);dtRapid=Math.max(0,dtRapid-dt);dtShield=Math.max(0,dtShield-dt);invul=Math.max(0,invul-dt);frenzy=Math.max(0,frenzy-dt);fireCd-=dt;
   const active=[frenzy>0?'FRENZY '+Math.ceil(frenzy)+'s':'',dtDouble>0?'2× '+Math.ceil(dtDouble)+'s':'',dtRapid>0?'RAPID '+Math.ceil(dtRapid)+'s':'',dtShield>0?'SHIELD '+Math.ceil(dtShield)+'s':''].filter(Boolean).join('  ·  ');
   if(s.powers!==active)store.patch({powers:active});
   const manual=fireBuffer>0||[...held.values()].includes('fire');
   fireBuffer=Math.max(0,fireBuffer-dt);
   if(!held.has('mouse')&&!fireBuffer)aim=undefined;
   if((s.auto||manual||frenzy>0)&&fireCd<=0){
    const firing=resolvePlayerFiring({
     x,y,facing:bossChallengeMode?(foes.find(e=>e.type==='boss')?.x??x)>=x?1:-1:facing,floor:FLOOR,hero:s.hero,weapon:s.weapon,arsenal:s.arsenal,
     manual:bossChallengeMode?false:manual,aim:bossChallengeMode?null:manual&&aim?aim:null,frenzy:frenzy>0,rapid:dtRapid>0,doubleDamage:dtDouble>0,
     targets:foes.map(e=>({x:e.x,y:e.y,height:stats[e.type].h,isBoss:e.type==='boss'})),
    });
    facing=firing.facing;
    if(firing.directTargetIndex!==null){
     const close=foes[firing.directTargetIndex];
     if(close)hurtEnemy(close,firing.damage,firing.muzzleX,firing.muzzleY);
    }else{
     for(const shot of firing.projectiles){
      bullet(shot.x,shot.y,shot.dx,shot.dy,shot.damage,false,shot.radius,shot.weapon,shot.lifetime);
     }
    }
    fireCd=firing.cooldown;fireBuffer=0;
    flashMuzzle(firing.muzzleX,firing.muzzleY,facing,firing.aimSlope,dtDouble>0);recoil=.1;
    if(firing.weapon==='spread')sound(420,155,.12,'triangle',.12);else if(firing.weapon==='launcher')sound(660,210,.14,'triangle',.11);else if(isPizza())sound(570,295,.09,'triangle',.082);else if(isFries())sound(650,420,.052,'triangle',.054);else burgerPop(dtDouble>0,dtRapid>0);
    if(!shotLogged){shotLogged=true;event('combat_first_shot',{automatic:s.auto&&!manual,weapon:firing.weapon});}
   }
   stepMeteor(dt);
   for(const e of foes){
    const delta=x-e.x,dist=Math.abs(delta),sgn=delta>=0?1:-1;
    const arenaBoss=e.type==='boss', retreated=arenaBoss&&x<current.left+2;
    if(retreated){
     if(e.warn>0||e.dash>0){e.warn=0;e.dash=0;plateMarks=[];store.patch({bossWarning:''});}
     e.wait=Math.max(e.wait,.38);e.recovery=0;continue;
    }
    const lead=clamp(vx*.24,-78,78), hard=store.get().difficulty==='hard', story=store.get().difficulty==='story';
    e.wait-=dt*(s.gameMode==='survival'?1+(survivalWave-1)*.035:1);e.flash-=dt;e.recovery=Math.max(0,e.recovery-dt);if(e.flash<=0)e.body.tint=e.warn>0?(Math.sin(clock*36)>0?0xffb0a3:0xffffff):0xffffff;
    if(!arenaBoss&&followLedges(e,dt,current.right-34))continue;
    if(e.warn>0){
     e.warn-=dt;
     if(e.warn<=0){
      if(e.type==='boss'){
       const kind=attack(e.pattern);
       const resolution=resolveBossAttack({
        attack:kind,pattern:e.pattern,attacks:attacks(),difficulty:s.difficulty,phase:bossPhase,miniboss:isMini(),
        bossX:e.x,bossY:e.y,face:e.face,floor:FLOOR,arenaLeft:current.left,arenaRight:current.right,
        plateMarks,aimSlope:e.aimSlope,
       });
       for(const shot of resolution.projectiles)bullet(shot.x,shot.y,shot.dx,shot.dy,shot.damage,true,shot.radius);
       if(kind==='shockwave'){puff(e.x,FLOOR-6,0xf8ae87,15,180);shake=10;}
       else if(kind==='charge')sound(210,72,.26,'triangle',.064);
       else if(kind==='sludge')for(const px of plateMarks)puff(px,FLOOR,0xd5de7b,7,155);
       store.patch({bossWarning:''});plateMarks=[];
       event('combat_boss_attack',{pattern:kind,phase:bossPhase,miniboss:isMini(),chapter:chapterIndex+1});
       e.pattern=resolution.nextPattern;
       e.recovery=resolution.recovery;
       e.wait=resolution.wait;
      }else if(e.shotReady){
       const fx=e.x+e.face*28,fy=e.y-40, speed=(e.type==='treadmill'?405:e.type==='kettle'?350:318)/Math.hypot(1,e.aimSlope);
       bullet(fx,fy,e.face*speed,e.aimSlope*speed,e.type==='treadmill'?12:e.type==='kettle'?13:8,true,e.type==='kettle'?13:9);
       if(e.type==='treadmill'&&hard&&zone>0)bullet(fx,fy,e.face*speed*.88,e.aimSlope*speed-61,8,true,8);
       puff(fx,fy,0xff9f80,5,105);event('combat_enemy_fired',{enemy:e.type,elevated:e.y<FLOOR-65});
       e.wait=(e.type==='treadmill'?1.63:e.type==='kettle'?2.42:2.15)*rule().tempo;
      }else if(e.type==='kettle'&&dist>77&&!e.perch){e.dash=.37;e.wait=1.9*rule().tempo;}
      else{if(delta*e.face> -17&&dist<(e.type==='kettle'?102:89)&&Math.abs(y-e.y)<57)hurt(e.type==='kettle'?17:11);puff(e.x+e.face*35,e.y-25,0xe6aeaf,8);e.wait=(e.type==='kettle'?1.21:1.02)*rule().tempo;}
      sound(110,63,.13,'triangle',.037);
     }
    } else if(e.dash>0){
     if(arenaBoss){
      const movement=advanceBossDash({
       x:e.x,dash:e.dash,face:e.face,deltaSeconds:dt,speed:isMini()?510:640,
       playerX:x,playerY:y,floor:FLOOR,contactRange:104,contactDamage:isMini()?17:25,
      });
      e.x=movement.x;e.dash=movement.dash;
      if(movement.finished){const timing=resolveBossDashRecovery(s.difficulty,bossPhase);e.recovery=timing.recovery;e.wait=timing.wait;}
      if(movement.contactDamage>0)hurt(movement.contactDamage);
     }else{
      e.dash-=dt;if(e.dash<=0)e.recovery=.78;
      e.x+=e.face*385*dt;
      if(Math.abs(x-e.x)<59&&y>FLOOR-54)hurt(17);
     }
     if(Math.random()<.35)puff(e.x-e.face*63,e.y-5,0xd3a6a3,2,105);
    } else{
     const range=arenaBoss?(isMini()?290:350):e.type==='treadmill'?295:e.type==='kettle'?88:55;
     if(!story&&!arenaBoss&&e.type==='dumbbell'&&dist<225&&dist>85&&foes.some(o=>o!==e&&(o.x-x)*delta<0&&Math.abs(o.x-x)<dist)&&e.wait>0)e.orbit=.22;
     e.orbit=Math.max(0,e.orbit-dt);
     const crowd=arenaBoss?0:foes.reduce((sum,o)=>o===e||Math.abs(o.x-e.x)>=60?sum:sum+(e.x>=o.x?1:-1)*(60-Math.abs(e.x-o.x))*.8,0);
     const survivalSpeed=s.gameMode==='survival'?Math.min(1.65,1+(survivalWave-1)*.025):1;
     if(arenaBoss){
      const movement=advanceBossPursuit({bossX:e.x,playerX:x,speed:stats[e.type].speed*survivalSpeed,deltaSeconds:dt,preferredRange:range,backoffDistance:150});
      e.x=movement.x;e.face=movement.face;
     }else{
      e.face=sgn;
      if(dist>range || (dist<150&&e.type==='treadmill'))e.x+=sgn*(dist>range?(e.orbit>0?1.26:1):-.64)*stats[e.type].speed*survivalSpeed*dt;
     }
     e.x+=crowd*dt;
     const extra=arenaBoss?145:e.type==='kettle'?108:e.type==='treadmill'?100:24;
     const ranged=!arenaBoss&&(e.type==='treadmill'||dist>(e.type==='kettle'?158:72)||Math.abs(y-e.y)>68);
     const fireRange=e.type==='treadmill'?400:e.type==='kettle'?310:275;
     const anotherAiming=foes.some(o=>o!==e&&o.type!=='boss'&&o.warn>0&&o.shotReady);
     if(e.wait<=0&&(ranged?dist<fireRange&&!anotherAiming:dist<range+extra)){
      e.shotReady=ranged;
      e.warn=arenaBoss?.65:ranged?(e.type==='treadmill'?.47:.60):e.type==='kettle'?.48:.35;
      ring(e.x,e.y-stats[e.type].h*.44,ranged?0xffcf84:0xff9378,stats[e.type].w,ranged?e.warn:.34);
      if(ranged){
       const dx=x+lead-(e.x+e.face*28),dy=y-e.y;
       e.aimSlope=clamp(dy/Math.max(31,dx*e.face),-2.1,2.1);sound(230,380,.11,'triangle',.035);
      }
      if(e.type==='boss'){
      const preparation=prepareBossAttack({
       attacks:attacks(),pattern:e.pattern,difficulty:s.difficulty,phase:bossPhase,miniboss:isMini(),story,
       bossX:e.x,bossY:e.y,face:e.face,playerX:x,playerY:y,playerVelocity:vx,
       arenaLeft:current.left,arenaRight:current.right,
      });
      e.warn=e.windup=preparation.warning;
      e.aimSlope=preparation.aimSlope;
      plateMarks=preparation.plateMarks;
      store.patch({bossWarning:warnings[preparation.attack]});playBossWarning(preparation.attack);
     }}
    }
    e.x=clamp(e.x,(arenaBoss?current.left:routes[0].left)+32,current.right-34);
    if(e.type!=='boss' && dist<stats[e.type].w+14&&e.warn<=0&&Math.abs(y-e.y)<44)hurt(9);
   }
   for(let i=shots.length-1;i>=0;i--){
    const b=shots[i],motion=advanceProjectile(b,dt);b.ttl=motion.ttl;b.x=motion.x;b.y=motion.y;b.g.position.set(b.x,b.y);if(b.weapon!=='launcher'||isPizza())b.g.rotation+=dt*(b.dx<0?-8:8);
    if(motion.canCollide){
     if(b.enemy){if(projectileHitsPlayer({x:b.x,y:b.y,radius:b.r},{x,y},zone<miniZone()||x>=current.left+2)){hurt(b.damage);b.ttl=0;}}
     else for(const e of foes){
      const m=stats[e.type];
      if(e.type==='boss'){
       const bossHit=resolveBossHit({
        source:{type:'projectile',projectile:{x:b.x,y:b.y,radius:b.r},alreadyHit:b.hits?.has(e)??false},
        target:{x:e.x,y:e.y,width:m.w,height:m.h},health:e.hp,damage:b.damage,isMiniBoss:isMini(),
        difficulty:store.get().difficulty,recovery:e.recovery,phase:bossPhase,
        phaseTransitionThreshold:maxEnemy(e.type)*.5,
       });
       if(bossHit.collided&&bossHit.hit){hurtEnemy(e,b.damage,b.x,b.y,bossHit.hit);b.hits?.add(e);if(!b.hits||b.hits.size>=3)b.ttl=0;break;}
      }else if(projectileHitsEnemy({x:b.x,y:b.y,radius:b.r},{x:e.x,y:e.y,width:m.w,height:m.h},b.hits?.has(e)??false)){
       hurtEnemy(e,b.damage,b.x,b.y);b.hits?.add(e);if(!b.hits||b.hits.size>=3)b.ttl=0;break;
      }
     }
    }
    if(b.ttl<=0||isProjectileOutOfBounds(b.y,FLOOR)){b.g.destroy();shots.splice(i,1);}
   }
   for(let i=drops.length-1;i>=0;i--){
    const a=drops[i];a.age+=dt;
    if(a.y<FLOOR-10 || a.dy<0){a.x+=a.dx*dt;a.y+=a.dy*dt;a.dy+=830*dt;if(a.y>=FLOOR-10){a.y=FLOOR-10;a.dy=0;}}
    const dif=x-a.x,mag=a.kind==='coin'?145:56;
    if(a.age>.14&&Math.abs(dif)<mag&&Math.abs(y-a.y)<108){const f=Math.min(1,dt*(a.kind==='coin'?9:6));a.x+=dif*f;a.y+=(y-32-a.y)*f;}
    a.root.position.set(a.x,a.y+Math.sin(a.age*7)*4);a.root.scale.x=a.kind==='coin'?.64+.36*Math.abs(Math.sin(a.age*8)):1;
    if(a.age>.2&&Math.abs(x-a.x)<33&&Math.abs(y-32-a.y)<40){
     const st=store.get();if(a.kind==='coin'){store.patch({coins:st.coins+1,bank:st.bank+1,charge:Math.min(3,st.charge+1),score:st.score+25});progressChanged();event('pickup_coin_collected',{coins:st.coins+1});event('score_changed',{score:st.score+25});sound(880,1310,.09,'sine',.065);if(st.charge===2)notice(heroes[s.hero].special.toUpperCase()+' READY!',1.8);}
     else{if(a.kind==='double')dtDouble=14;if(a.kind==='rapid')dtRapid=13;if(a.kind==='shield')dtShield=14;if(a.kind==='health')store.patch({hp:Math.min(startingHealth(),st.hp+32)});event('pickup_power_collected',{power:a.kind});say(powers[a.kind],x,y-94,tint[a.kind]);sound(410,965,.23,'sine',.08);}
     puff(a.x,a.y,tint[a.kind],5,109);a.root.destroy({children:true});drops.splice(i,1);
    }else if(a.age>50){a.root.destroy({children:true});drops.splice(i,1);}
   }
   if(radioTimer>0){radioTimer-=dt;if(radioTimer<=0)store.patch({radio:''});}
   if(cueTimer>0){cueTimer-=dt;if(cueTimer<=0)store.patch({cue:''});}
   if(victoryTimer>0){victoryTimer-=dt;if(victoryTimer<=0&&store.get().mode==='play')finish(true);}
  }
  trails.clear();danger.clear();
  for(const b of shots){if(b.enemy||b.ttl<=0)continue;
   const stretch=Math.min(b.weapon==='launcher'?.067:.035,(b.life-b.ttl)*.66);
   if(stretch>0){
    const a=b.weapon==='launcher'?0x8ef0d6:b.damage===20?0xff8a66:0xffcb62;
    line(trails,[b.x,b.y,b.x-b.dx*stretch,b.y-b.dy*stretch],a,3);
    if(stretch>.02)line(trails,[b.x-b.dx*.018,b.y-b.dy*.018-5,b.x-b.dx*stretch,b.y-b.dy*stretch-5],0xffebac,1.5);
   }
  }
  const boss=foes.find(e=>e.type==='boss');
  if(boss){
   const guard=!isMini()&&boss.recovery<=0&&s.difficulty!=='story';
   boss.guard.visible=guard&&boss.warn<=0;
   if(guard!==store.get().bossGuard&&s.mode==='play')store.patch({bossGuard:guard});
  }
  for(const e of foes){
   if(e.type==='boss'||!e.shotReady||e.warn<=0)continue;
   const sx=e.x+e.face*28,sy=e.y-40,reach=56;
   danger.moveTo(sx,sy).lineTo(sx+e.face*reach,sy+e.aimSlope*reach).stroke({color:0xffbd78,width:2,alpha:.72,cap:'round'});
  }
  if(boss&&boss.warn>0){
   const a=.33+.47*clamp(1-boss.warn/boss.windup,0,1), start=boss.x+boss.face*42, kind=attack(boss.pattern), arena=routes[zone];
   if(kind==='falling'||kind==='sludge'){
    for(const px of plateMarks)warningLane(danger,px,kind==='sludge'?31:26,kind==='sludge'?0xd6ee8d:0xfacc6e);
   }else if(kind==='pincer'){
    for(const [lo,hi,d] of [[arena.left+14,arena.left+255,1],[arena.right-14,arena.right-255,-1]]){
     danger.moveTo(lo,FLOOR-11).lineTo(hi,FLOOR-11).stroke({color:0xffa073,alpha:a,width:12,cap:'round'});
     for(let j=1;j<5;j++){const k=lo+d*j*44;line(danger,[k-d*10,FLOOR-20,k,FLOOR-11,k-d*10,FLOOR-2],0xffd88c,3);}
    }
   }else if(kind==='shockwave'){
    for(const direction of [-1,1]){
     const px=clamp(boss.x+direction*46,arena.left,arena.right),end=clamp(boss.x+direction*510,arena.left,arena.right);
     danger.moveTo(px,FLOOR-10).lineTo(end,FLOOR-10).stroke({color:0xffa073,alpha:a,width:12,cap:'round'});
     for(let d=30;d<Math.abs(end-px);d+=54){const q=px+d*direction;line(danger,[q-direction*10,FLOOR-18,q,FLOOR-10,q-direction*10,FLOOR-2],0xffdf97,3);}
    }
   }else if(kind!=='plates'&&kind!=='spray'){
    const end=clamp(start+boss.face*(kind==='charge'?(isMini()?375:555):535),arena.left,arena.right);
    danger.moveTo(start,FLOOR-10).lineTo(end,FLOOR-10).stroke({color:0xffa073,alpha:a,width:12,cap:'round'});
    for(let d=35;d<Math.abs(end-start)-8;d+=53){const p=start+d*boss.face;danger.moveTo(p-boss.face*11,FLOOR-19).lineTo(p,FLOOR-10).lineTo(p-boss.face*11,FLOOR-1).stroke({color:0xffe39a,alpha:a+.15,width:3});}
   }else if(kind==='spray'){
    const muzzle=boss.x+boss.face*60, ny=FLOOR-71;
    for(let j=-2;j<=2;j++)danger.moveTo(muzzle,ny).lineTo(muzzle+boss.face*236,ny+236*(boss.aimSlope+j*57/340)).stroke({color:0xffcc89,alpha:a,width:3,cap:'round'});
   }else for(let j=0;j<3;j++){
    const ny=FLOOR-48-j*36;
    danger.moveTo(start,ny).lineTo(start+boss.face*226,ny).stroke({color:0xffcc89,alpha:a,width:3,cap:'round'});
   }
  }
  updateFeedbackParticles(puffs,dt);
  recoil=Math.max(0,recoil-dt);shake=Math.max(0,shake-dt*42);
  camera+=(clamp(x-365,0,routes[finalZone()].right-W+70)-camera)*Math.min(1,dt*7);world.x=-camera+(shake?Math.sin(clock*102)*shake*.6:0);sky.x=-camera*.25;props.show(camera);
  if(cache.visible&&s.objective==='collect')cacheLabel.y=-98+Math.sin(clock*6)*4;
  const stride=Math.min(1,Math.abs(vx)/220), gait=clock*17;
  const hero=isPizza()?pizza:isFries()?fries:burger;
  burger.root.visible=hero===burger;pizza.root.visible=hero===pizza;fries.root.visible=hero===fries;
  if(shieldArt.parent!==hero.root)hero.root.addChildAt(shieldArt,0);
  hero.root.position.set(x,y);hero.body.scale.x=facing;hero.body.y=Math.sin(clock*6)*1.4-Math.abs(Math.sin(gait))*stride*3;hero.body.rotation=-facing*stride*.065;hero.arm.x=23-recoil*75;
  hero.legs[0].rotation=grounded?Math.sin(gait)*stride*.66:.32;hero.legs[1].rotation=grounded?-Math.sin(gait)*stride*.66:-.48;
  hero.root.alpha=invul>0&&dtShield<=0&&Math.sin(clock*39)>0?.58:1;shieldArt.visible=dtShield>0;shieldArt.alpha=.31+Math.sin(clock*8)*.08;shadow.position.set(x,(landed?.y??FLOOR)+1);shadow.scale.x=landed?1:clamp(1-(FLOOR-y)/245,.45,1);
  for(const e of foes){e.root.position.set(e.x,e.y);e.shadow.position.set(e.x,(e.perch?.y??FLOOR)+1);e.shadow.alpha=e.hop?.23:.56;e.body.scale.x=e.face===1?-1:1;e.body.y=-Math.abs(Math.sin(clock*(e.type==='boss'?6:13)+e.x*.03))*(e.warn>0?2:4);e.body.rotation=e.warn>0?Math.sin(clock*27)*.037:e.dash>0?e.face*.19:Math.sin(clock*8+e.x*.025)*.038;}
 }
 app.ticker.add(tick);
 return {destroy(){finishReplay('abandoned');music.stop();if(props!==city)city.root.destroy({children:true});app.ticker.remove(tick);unsub();window.removeEventListener('food-legends:boss-challenge-start',startBossChallenge);window.removeEventListener('keydown',keydown);window.removeEventListener('keyup',keyup);window.removeEventListener('blur',clearInput);window.removeEventListener('pointerup',releaseMouse);root.removeAllListeners();if(receiver===act)receiver=undefined;void audio?.close().catch(()=>{});}};
}