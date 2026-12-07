import { useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { store, useStore } from '../state/store.ts';
import { progressChanged } from '../state/progress.ts';
import { difficulty, heroes, type Difficulty, type Hero } from '../game/options.ts';
import { event } from '../sdk/runSdk.ts';
import { control, type Action } from '../game/cityScene.ts';
import { chapters, objectives } from '../game/campaign.ts';
import { recruits, upgradeList, weapons, type Upgrade } from '../game/arsenal.ts';
import { setShop } from '../state/shop.ts';
import WeaponShop from './WeaponShop.tsx';
import CollectiblesGallery from './CollectiblesGallery.tsx';
import CombatFeedbackHud from './CombatFeedbackHud.tsx';
import WalletConnect from './WalletConnect.tsx';
import SurvivalLeaderboard from './SurvivalLeaderboard.tsx';

function Hold({action,title,children,hint,extra=''}:{action:Action;title:string;children:ReactNode;hint:string;extra?:string}){
    const source=(e:ReactPointerEvent)=>`touch${e.pointerId}`;
    const up=(e:ReactPointerEvent)=>control(action,false,source(e));
    return <button type="button" className={'arc-btn held '+extra} aria-label={title}
        onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);control(action,true,source(e));}}
        onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}
        onClick={e=>{if(e.detail===0){control(action,true,'accessible');setTimeout(()=>control(action,false,'accessible'),110);}}}>
        <b>{children}</b><small>{hint}</small>
    </button>;
}
export default function Hud(){
    const [collectionOpen, setCollectionOpen] = useState(false);
    const s=useStore();const ended=s.mode==='lost'||s.mode==='won'; const overlay=s.stopped||s.paused||ended;
    const chapter=chapters[s.chapter], hasNext=s.mode==='won'&&s.chapter<chapters.length-1;
    const canRetry=s.mode==='lost'&&s.checkpoint;
    const miniboss=s.boss>=0&&!s.checkpoint, bossName=miniboss?chapter.mini.name:chapter.boss;
    const outsideBoss=s.boss>0&&s.zone<chapter.zones.length-(miniboss?2:1);
    const hero=heroes[s.hero], maxHp=hero.hp+difficulty[s.difficulty].health, hp=s.mode==='ready'?maxHp:s.hp;
    const canPlay=(id:Hero)=>id==='burger'||(id==='pizza'?s.pizzaUnlocked:s.friesUnlocked);
    const mode=(id:Difficulty)=>{store.patch({difficulty:id});progressChanged(true);event('settings_difficulty_selected',{difficulty:id});};
    const toggleMusic=()=>{const enabled=!store.get().music;store.patch({music:enabled});progressChanged(true);event('settings_music_toggled',{enabled});};
    const select=(hero:Hero)=>{
        const current=store.get();
        if(current.mode!=='ready'||current.paused)return;
        const unlocked=hero==='burger'||(hero==='pizza'?current.pizzaUnlocked:current.friesUnlocked);
        if(!unlocked)return;
        store.patch({hero});progressChanged(true);
        event('crew_hero_selected',{hero});
    };
    const runTime=Math.floor(s.runSeconds/60)+':'+String(s.runSeconds%60).padStart(2,'0');
    return <div className="hud">
        <header className="top-strip">
            <div className="identity">
                <div className="burger-badge" aria-hidden="true"><i/><i/><i/></div>
                <div className="health-info"><div className="health-title"><b>{hero.name.toUpperCase()}</b><span>{hp}<em> / {maxHp}</em></span></div><div className="health-track" role="progressbar" aria-label="Hero health" aria-valuenow={hp} aria-valuemin={0} aria-valuemax={maxHp}><i style={{transform:`scaleX(${hp/maxHp})`}}/></div></div>
            </div>
            <div className="brand" aria-label="Junk Food World"><span>JUNK FOOD</span><b>W O R L D</b></div>
            <div className="right-top">
                <div className="stat"><small>SCORE</small><b>{String(s.score).padStart(5,'0')}</b></div>
                <div className="stat coin"><small>COINS</small><b><i aria-hidden="true">¢</i> {s.coins}</b></div>
                <button type="button" className="small-btn" onClick={()=>control('mute')} aria-label={s.muted?'Unmute sound':'Mute sound'} title={s.muted?'Unmute sound':'Mute sound'}>{s.muted?'♪̸':'♪'}</button>
                <button type="button" className="small-btn" onClick={()=>control('pause')} disabled={s.mode!=='play'} aria-label="Pause" title="Pause (Esc)">Ⅱ</button>
                <WalletConnect />
            </div>
        </header>
        {s.gameMode==='survival'?<div className="block-badge survival-badge"><span className="block-num">W{s.survival.wave}</span><span className="block-title"><small>SURVIVAL</small><strong>{Math.floor(s.runSeconds/60)}:{String(s.runSeconds%60).padStart(2,'0')}</strong></span></div>:<div className="block-badge"><span className="block-num">0{s.zone+1}<em>/0{chapter.zones.length}</em></span><span className="block-title"><small>{chapter.title.toUpperCase()}</small><strong>{chapter.zones[s.zone]}</strong></span><div className="block-progress" aria-label={`Block ${s.zone+1} of ${chapter.zones.length}`}>{chapter.zones.map((name,i)=><i key={name} className={i<=s.zone?'done':''}/>)}</div></div>}
        {s.mode==='ready'&& !overlay && <><div className="mission story-mission"><div className="eyebrow">★ &nbsp; CHAPTER 0{s.chapter+1} / {chapter.name.toUpperCase()}</div><h1>{chapter.title}</h1><p className="story-copy">{chapter.intro}</p><div className="crew-pick">
            <div className="crew-caption"><span>CHOOSE YOUR HERO</span><b>{s.bank} FOOD COINS</b></div>
            <div className="crew-buttons">
                {(Object.keys(heroes) as Hero[]).map(id=>{
                    const h=heroes[id],owned=canPlay(id),r=id==='burger'?undefined:recruits[id];
                    return <button type="button" key={id} onClick={()=>owned?select(id):setShop(true,'hero_picker')} aria-pressed={s.hero===id} title={owned?h.weapon+' · '+h.special:r?.unlock+' · '+r?.cost+' Food Coins'}><b>{h.name}</b><small>{s.hero===id?'READY':owned?h.weapon:r&&s.unlockedChapter<r.chapter?'CLEAR CH. '+r.chapter:'¢ '+r?.cost+' TO RECRUIT'}</small></button>;
                })}
            </div>
            <div className="crew-perk">{s.weapon==='standard'?hero.weapon:weapons[s.weapon].name} <span>•</span> {hero.special}</div>
        </div><div className="mission-actions"><button type="button" className="primary-btn" onClick={()=>control('start')}>LET'S ROLL <span>→</span></button><button type="button" className="primary-btn crew-back" onClick={()=>control('survival')}>SURVIVAL ∞</button><button type="button" className="primary-btn crew-back" onClick={()=>setShop(true)}>WEAPON SHOP</button><button type="button" className="primary-btn collection-entry" onClick={()=>setCollectionOpen(true)}>FOOD LEGENDS <span>★</span></button></div></div>
        <aside className="chapter-card"><nav aria-label="Campaign map"><div className="eyebrow">CAMPAIGN MAP</div>{chapters.map((item,i)=><button type="button" key={item.title} onClick={()=>control('chapter',true,String(i))} disabled={i>s.unlockedChapter} aria-pressed={i===s.chapter}><span>0{i+1}</span><strong>{item.title}</strong><small>{i>s.unlockedChapter?'LOCKED':i===s.chapter?'HERE':'PLAY'}</small></button>)}</nav>
        <SurvivalLeaderboard />
        <div className="mission-options"><div className="eyebrow">DIFFICULTY</div><div className="mode-row" role="group" aria-label="Difficulty">{(Object.keys(difficulty) as Difficulty[]).map(id=><button title={difficulty[id].detail} type="button" key={id} aria-pressed={s.difficulty===id} onClick={()=>mode(id)}>{difficulty[id].label}</button>)}</div><p>{difficulty[s.difficulty].detail}</p><button className="music-switch" type="button" onClick={toggleMusic} aria-pressed={s.music}><span>♫ SOUNDTRACK</span><b>{s.music?'ON':'OFF'}</b></button></div></aside></>}
        {!overlay&&s.mode==='play'&&s.zone===0&&s.objective==='collect'&&<div className="objective-tag" role="status">◆ {objectives[s.chapter].item} →</div>}
        <CombatFeedbackHud cue={s.bossWarning||s.cue} boss={s.boss>=0?{
            name:bossName,health:s.boss,miniboss,phase:s.bossPhase,guarded:s.bossGuard,
            guardLabel:!miniboss&&s.difficulty!=='story'&&s.boss>0
                ?outsideBoss?'RETURN TO THE ARENA':s.bossWarning?'WINDUP · WATCH THE WARNING':s.bossGuard?'GUARD UP · SHOTS DEAL LESS DAMAGE':'OPEN · FULL DAMAGE'
                :undefined,
        }:undefined} />
        {s.radio&&s.mode==='play'&&!overlay&&<div className={'dispatch'+(s.elevated?' dispatch-elevated':'')} role="status"><div className="dispatch-icon" aria-hidden="true">◈</div><div><b>{s.radio.split(': ')[0]}</b><p>{s.radio.slice(s.radio.indexOf(': ')+2)}</p></div></div>}
        <footer className="control-deck" inert={overlay}>
            <div className="control-group"><Hold action="left" title="Move left" hint="A / ←">‹</Hold><Hold action="right" title="Move right" hint="D / →">›</Hold><div className="deck-caption"><b>MOVE</b><small>KEEP THE CITY CRUNCHY</small></div></div>
            <div className="auto-group"><button type="button" onClick={()=>control('auto')} className={'auto-btn '+(s.auto?'active':'')} aria-pressed={s.auto} title="Toggle auto-fire (F)"><i/><span>AUTO FIRE</span><strong>{s.auto?'ON':'OFF'}</strong><kbd>F</kbd></button>{s.powers&&<div className="power-badge">{s.powers}</div>}</div>
            <div className="control-group actions">{s.elevated&&s.mode==='play'&&!overlay&&<button type="button" className="arc-btn drop-btn" onClick={()=>control('drop')} title="Drop through ledge (↓ or S)" aria-label="Drop through ledge"><b>↓</b><small>DROP</small></button>}<Hold action="jump" title="Jump: tap again in the air to double jump" hint="JUMP ×2">↑</Hold><Hold action="fire" title="Shoot" hint="J / CLICK" extra="fire-btn">✦</Hold><button type="button" title={`${hero.special} (E): collect three Food Coins`} aria-label={`${hero.special}: ${s.charge} out of 3 coins charged`} onClick={()=>control('blast')} className={'arc-btn blast-btn '+(s.charge===3?'charged':'')}><b>ϟ</b><small>{hero.short+(s.charge===3?'!':` ${s.charge}/3`)}</small></button></div>
        </footer>
        {overlay&&<div className="modal-shade"><section className="result" role="dialog" aria-modal="true" aria-label={ended?'Run result':'Paused'}>
            <div className="eyebrow">★ &nbsp; {s.gameMode==='survival'?'ENDLESS SURVIVAL':chapter.title.toUpperCase()} &nbsp; ★</div>
            <h2>{ended?(s.gameMode==='survival'?'SURVIVAL OVER':s.mode==='won'?(hasNext?'CHAPTER CLEAR!':'SNACKS ARE BACK!'):'GAME OVER'):'ON A BREAK'}</h2>
            <div className="result-mode">{s.gameMode==='survival'?'SURVIVAL':difficulty[s.difficulty].label.toUpperCase()+' MODE'}</div>
            {ended&&<p>{s.gameMode==='survival'?'The gym monsters took this run.':s.mode==='won'?chapter.ending:'The gym monsters took this round.'}</p>}
            {!ended&&s.mode==='play'&&<div className="pause-loadout" aria-label="Current loadout">
                <div className="pause-weapon">
                    <span className="pause-weapon-icon" aria-hidden="true">{weapons[s.weapon].icon}</span>
                    <div><small>EQUIPPED WEAPON</small><strong>{s.weapon==='standard'?`Standard · ${hero.weapon}`:weapons[s.weapon].name}</strong></div>
                </div>
                <dl className="pause-upgrades">{(Object.keys(upgradeList) as Upgrade[]).map(id=><div key={id}>
                    <dt>{upgradeList[id].name}</dt>
                    <dd><span>Lv.</span> {s.arsenal[id]}<span> / {upgradeList[id].prices.length}</span></dd>
                </div>)}</dl>
            </div>}
            {s.mode==='won'&&s.chapter<2&&!canPlay(s.chapter===0?'pizza':'fries')&&<div className="recruit-reward">★ RECRUIT {s.chapter===0?'PIZZA FOR 24':'FRIES FOR 40'} FOOD COINS AT THE WEAPON SHOP</div>}
            {ended&&<div className="result-stats">{s.gameMode==='survival'?<><div>SCORE<strong>{s.survival.score.toLocaleString()}</strong></div><div>WAVE<strong>{s.survival.wave}</strong></div><div>DEFEATED<strong>{s.survival.enemiesDefeated}</strong></div><div>TIME<strong>{Math.floor(s.survival.duration/60)+':'+String(s.survival.duration%60).padStart(2,'0')}</strong></div></>:<><div>SCORE <strong>{s.score}</strong></div><div>FOOD COINS <strong>{s.coins}</strong></div><div>DEFEATED <strong>{s.kills}</strong></div><div>TIME <strong>{runTime}</strong></div></>}</div>}
            {s.gameMode==='survival'&&ended&&<p className="survival-submit" role="status">{s.survival.submissionMessage||'Checking score submission…'}</p>}
            {!s.paused&&<div className="result-actions"><button type="button" className="primary-btn" onClick={()=>control(canRetry?'checkpoint':hasNext?'next':ended?'start':'pause')}>{canRetry?'RETRY BOSS':hasNext?'NEXT CHAPTER':ended?s.gameMode==='survival'?'RETRY SURVIVAL':'PLAY AGAIN':'RESUME'} <span>→</span></button>{canRetry&&<button className="primary-btn crew-back" type="button" onClick={()=>control('start')}>RESTART CHAPTER</button>}{ended?<button className="primary-btn crew-back" type="button" onClick={()=>control('crew')}>{s.gameMode==='survival'?'RETURN TO MENU':'MAP & HEROES'}</button>:<button className="primary-btn crew-back" type="button" aria-pressed={s.music} onClick={toggleMusic}>♫ {s.music?'MUSIC ON':'MUSIC OFF'}</button>}</div>}
        </section></div>}
        <WeaponShop />
        <CollectiblesGallery open={collectionOpen} onClose={()=>setCollectionOpen(false)} />
    </div>;
}
