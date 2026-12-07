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
import BossLeaderboard from './BossLeaderboard.tsx';
import SurvivalLeaderboard from './SurvivalLeaderboard.tsx';

function Hold({action,title,children,hint,extra=''}:{action:Action;title:string;children:ReactNode;hint:string;extra?:string}){
    const source=(e:ReactPointerEvent)=>`touch${e.pointerId}`;
    const up=(e:ReactPointerEvent)=>control(action,false,source(e));
    return <button type="button" className={'arc-btn held '+extra} aria-label={title}
        onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);control(action,true,source(e));}}
        onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}
        onClick={e=>{if(e.detail=¶»§q«^