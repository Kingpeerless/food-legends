import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { store } from './store.ts';
import { sdkReady } from '../sdk/runSdk.ts';

export type { Hero } from '../game/options.ts';
import { chapters } from '../game/campaign.ts';
import { readArsenal, readLoadout } from '../game/arsenal.ts';
import { readAchievementProgress } from './achievements.ts';
const key='foodCrewProgress';
let writable=false, revision=0, saved=0, saving=false;
let storageBackend:'run'|'local'|undefined;
let timer:ReturnType<typeof setTimeout>|undefined;
export async function loadProgress(){
 try{
  let raw:string|null;
  if(sdkReady()){
   let deadline:ReturnType<typeof setTimeout>|undefined;
   raw=await Promise.race([
    RundotGameAPI.appStorage.getItem(key),
    new Promise<never>((_,reject)=>{deadline=setTimeout(()=>reject(new Error('Save load timed out')),2400);}),
   ]).finally(()=>clearTimeout(deadline));
   storageBackend='run';
  }else{
   // @rundot-ignore-storage -- standalone-only fallback; opaque RUN origins are caught below.
   raw=window.localStorage.getItem(key);
   storageBackend='local';
  }
  if(raw!==null){
   const data=JSON.parse(raw);
   if(!data||!Number.isSafeInteger(data.bank)||data.bank<0||typeof data.pizzaUnlocked!=='boolean')return;
   // Saved ownership is kept, but clearing a chapter no longer recruits for free.
   const unlockedChapter=Number.isInteger(data.unlockedChapter)?Math.min(chapters.length-1,Math.max(0,data.unlockedChapter)):0;
   store.patch({...readLoadout(data.ownedWeapons,data.weapon),arsenal:readArsenal(data.arsenal),achievementProgress:readAchievementProgress(data.achievementProgress,unlockedChapter),unlockedChapter,bank:data.bank,pizzaUnlocked:data.pizzaUnlocked,friesUnlocked:data.friesUnlocked===true,hero:data.friesUnlocked===true&&data.hero==='fries'?'fries':data.pizzaUnlocked&&data.hero==='pizza'?'pizza':'burger',difficulty:data.difficulty==='story'||data.difficulty==='hard'?data.difficulty:'arcade',music:data.music!==false});
  }
  writable=true;
 }catch{/* A failed load must never overwrite the player's save. */}
}
export function flushProgress(){
 if(timer!==undefined){clearTimeout(timer);timer=undefined;}
 if(!writable||saving||saved===revision)return;
 const {bank,pizzaUnlocked,friesUnlocked,hero,unlockedChapter,difficulty,music,arsenal,weapon,ownedWeapons,achievementProgress}=store.get();const snapshot=revision;
 saving=true;
 void (async()=>{
  try{
   const value=JSON.stringify({bank,pizzaUnlocked,friesUnlocked,hero,unlockedChapter,difficulty,music,arsenal,weapon,ownedWeapons,achievementProgress});
   if(storageBackend==='run')await RundotGameAPI.appStorage.setItem(key,value);
   // @rundot-ignore-storage -- standalone-only fallback; opaque RUN origins are caught below.
   else if(storageBackend==='local')window.localStorage.setItem(key,value);
   else return;
   saved=snapshot;
  }
  catch{/* Keep dirty for the next save point. */}
  finally{saving=false;if(revision!==snapshot)flushProgress();}
 })();
}
export function progressChanged(immediate=false){
 revision++;
 if(immediate){flushProgress();return;}
 if(writable&&timer===undefined)timer=setTimeout(flushProgress,1100);
}
