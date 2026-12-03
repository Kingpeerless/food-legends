import { recruits, upgradeList, weapons, type Recruit, type Upgrade, type Weapon, type SideWeapon, type ShopPage } from '../game/arsenal.ts';
import { event } from '../sdk/runSdk.ts';
import { store } from './store.ts';
import { progressChanged } from './progress.ts';

export function setShop(open:boolean,source='button'){
 const s=store.get();
 if(s.shopOpen===open||(open&&(s.mode!=='ready'||s.paused)))return;
 store.patch(open?{shopOpen:true,shopPage:source==='hero_picker'?'heroes':'weapons'}:{shopOpen:false});event(open?'shop_opened':'shop_closed',{source});
}
export function showShopPage(page:ShopPage){
 const s=store.get();if(!s.shopOpen||s.shopPage===page)return;
 store.patch({shopPage:page});event('shop_page_selected',{page});
}
export function equipWeapon(weapon:Weapon){
 const s=store.get();if(!s.shopOpen||s.mode!=='ready'||s.paused||s.weapon===weapon||(weapon!=='standard'&&!s.ownedWeapons[weapon]))return;
 store.patch({weapon});progressChanged(true);event('shop_weapon_equipped',{weapon});
}
export function buyWeapon(weapon:SideWeapon){
 const s=store.get(),{cost}=weapons[weapon];
 const result=!s.shopOpen||s.mode!=='ready'||s.paused?'unavailable':s.ownedWeapons[weapon]?'owned':s.bank<cost?'not_enough_coins':'ok';
 event('shop_weapon_purchase_attempted',{weapon,cost,result});if(result!=='ok')return;
 const bank=s.bank-cost;
 store.patch({bank,ownedWeapons:{...s.ownedWeapons,[weapon]:true}});progressChanged(true);
 event('shop_weapon_purchased',{weapon,cost,balance:bank});
}
export function recruitHero(id:Recruit){
 const s=store.get(), item=recruits[id];
 const owned=id==='pizza'?s.pizzaUnlocked:s.friesUnlocked;
 const reason=s.mode!=='ready'||!s.shopOpen||s.paused?'unavailable':owned?'owned':s.unlockedChapter<item.chapter?'chapter_locked':s.bank<item.cost?'not_enough_coins':'ok';
 event('shop_recruit_attempted',{hero:id,cost:item.cost,result:reason});
 if(reason!=='ok')return;
 const bank=s.bank-item.cost;
 store.patch({...id==='pizza'?{pizzaUnlocked:true}:{friesUnlocked:true},hero:id,bank});
 progressChanged(true);event('crew_hero_unlocked',{hero:id,price:item.cost,balance:bank});event('crew_hero_selected',{hero:id,source:'shop'});
}
export function buyUpgrade(id:Upgrade){
 const s=store.get(), level=s.arsenal[id], prices=upgradeList[id].prices;
 const price=prices[level];
 const reason=s.mode!=='ready'||!s.shopOpen||s.paused?'unavailable':price===undefined?'maxed':s.bank<price?'not_enough_coins':'ok';
 event('shop_upgrade_attempted',{upgrade:id,level:level+1,result:reason});
 if(reason!=='ok'||price===undefined)return;
 const bank=s.bank-price;
 store.patch({arsenal:{...s.arsenal,[id]:level+1},bank});
 progressChanged(true);event('shop_upgrade_purchased',{upgrade:id,level:level+1,price,balance:bank});
}
