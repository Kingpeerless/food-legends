import { useEffect, useRef } from 'react';
import { useStore } from '../state/store.ts';
import { buyUpgrade, buyWeapon, equipWeapon, recruitHero, setShop, showShopPage } from '../state/shop.ts';
import { recruits, upgradeList, weapons, type Recruit, type Upgrade, type Weapon } from '../game/arsenal.ts';
import { heroes } from '../game/options.ts';

export default function WeaponShop(){
 const s=useStore(), dialog=useRef<HTMLDialogElement>(null), scroll=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(scroll.current)scroll.current.scrollTop=0;},[s.shopOpen,s.shopPage]);
 useEffect(()=>{
  const el=dialog.current;if(!el)return;
  if(s.shopOpen&&!el.open)el.showModal();
  else if(!s.shopOpen&&el.open)el.close();
 },[s.shopOpen]);
 return <dialog ref={dialog} className="arsenal-dialog" aria-labelledby="arsenal-title" onCancel={e=>{e.preventDefault();setShop(false,'escape');}}>
  <div className="arsenal-top">
   <header><div className="eyebrow">★ FAST FOOD CITY SUPPLY CO.</div><h2 id="arsenal-title">Weapon Shop</h2></header>
   <div className="arsenal-tools"><div className="arsenal-wallet"><span aria-hidden="true">¢</span><div><small>FOOD COINS</small><strong aria-live="polite">{s.bank}</strong></div></div><button type="button" className="arsenal-close" aria-label="Close weapon shop" onClick={()=>setShop(false)}>×</button></div>
  </div>
  <div className="arsenal-nav" role="group" aria-label="Shop sections">{(['weapons','upgrades','heroes'] as const).map(page=><button type="button" aria-pressed={page===s.shopPage} key={page} onClick={()=>showShopPage(page)}>{page}</button>)}</div>
  <div className="arsenal-scroll" ref={scroll}>
  {s.shopPage==='weapons'&&<>
   <h3>Equip a weapon <span>Pick one before a mission · Works with every hero</span></h3>
   <div className="arsenal-grid armory">
    {(Object.keys(weapons) as Weapon[]).map(id=>{
     const item=weapons[id],owned=id==='standard'||s.ownedWeapons[id],active=s.weapon===id;
     return <article className={'arsenal-item weapon-card'+(active?' equipped':'')} key={id}>
      <div className="arsenal-item-head"><span className="arsenal-icon" aria-hidden="true">{item.icon}</span><div><b>{item.name}</b><small>{item.hint}</small></div></div>
      <p>{item.tradeoff}</p>
      {owned?<button type="button" onClick={()=>equipWeapon(id)} disabled={s.paused||active} aria-label={active?item.name+' equipped':'Equip '+item.name}><b>{active?'EQUIPPED':'EQUIP'}</b>{active&&<span aria-hidden="true">✓</span>}</button>
       :<button type="button" onClick={()=>buyWeapon(id)} disabled={s.paused||s.bank<item.cost} aria-label={`Buy ${item.name} for ${item.cost} Food Coins`}><b>{s.bank<item.cost?'NEED MORE COINS':'BUY'}</b><span>¢ {item.cost}</span></button>}
     </article>;
    })}
   </div>
  </>}
  {s.shopPage==='upgrades'&&<>
   <h3>Weapon upgrades <span>Permanent · Applies to every hero</span></h3>
   <div className="arsenal-grid">
    {(Object.keys(upgradeList) as Upgrade[]).map(id=>{
     const item=upgradeList[id],level=s.arsenal[id],price=item.prices[level];
     return <article className="arsenal-item" key={id}>
      <div className="arsenal-item-head"><span className="arsenal-icon" aria-hidden="true">{item.icon}</span><div><b>{item.name}</b><small>{item.tag}</small></div></div>
      <div className="arsenal-level"><span>LEVEL {level}/{item.prices.length}</span><strong>{level>0?'+'+level*item.bonus+'%':'BASE'}</strong></div>
      <div aria-hidden="true" className="arsenal-pips">{item.prices.map((cost,i)=><i key={cost} className={i<level?'filled':''}/>)}</div>
      <button type="button" onClick={()=>buyUpgrade(id)} disabled={s.paused||price===undefined||s.bank<price} aria-label={price===undefined?`${item.name} fully upgraded`:`Upgrade ${item.name} for ${price} Food Coins`}>
       {price===undefined?'MAX LEVEL':<><b>{s.bank<price?'NEED MORE COINS':'UPGRADE'}</b><span>¢ {price}</span></>}
      </button>
     </article>;
    })}
   </div>
  </>}
  {s.shopPage==='heroes'&&<>
   <h3>Recruit heroes <span>Clear the required chapter, then spend Food Coins</span></h3>
   <div className="arsenal-grid recruits">
    {(Object.keys(recruits) as Recruit[]).map(id=>{
     const h=heroes[id],r=recruits[id],owned=id==='pizza'?s.pizzaUnlocked:s.friesUnlocked,locked=s.unlockedChapter<r.chapter;
     return <article className="arsenal-item" key={id}>
      <div className="arsenal-item-head"><span className="arsenal-icon" aria-hidden="true">{id==='pizza'?'◢':'Ⅲ'}</span><div><b>{h.name}</b><small>{h.weapon} · {h.special}</small></div></div>
      <button type="button" onClick={()=>recruitHero(id)} disabled={s.paused||owned||locked||s.bank<r.cost} aria-label={owned?`${h.name} recruited`:locked?`${r.unlock} to recruit ${h.name}`:`Recruit ${h.name} for ${r.cost} Food Coins`}>
       {owned?'RECRUITED':<><b>{locked?r.unlock:s.bank<r.cost?'NEED MORE COINS':'RECRUIT'}</b><span>¢ {r.cost}</span></>}
      </button>
     </article>;
    })}
   </div>
  </>}
  </div>
 </dialog>;
}
