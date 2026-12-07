/**
 * Tiny external store bridging game code (Pixi ticker, SDK callbacks, plain
 * modules) and React — no state-library dependency. Game code calls
 * store.patch(); React components subscribe with useStore(selector).
 *
 * Keep this store for UI-FACING state only (phase, HUD numbers, popups).
 * Per-frame simulation state stays inside the Pixi scene — patching the
 * store every frame re-renders React every frame.
 */
import { useSyncExternalStore } from 'react';
import type { Difficulty, Hero } from '../game/options.ts';
import { emptyArsenal, type Arsenal, type Weapon, type WeaponStock, type ShopPage } from '../game/arsenal.ts';
import { emptyAchievementProgress, type AchievementProgress } from './achievements.ts';

/** The UI-facing app state. ADAPT: extend alongside the initial state below. */
export interface AppState {
    /** 'loading' → 'menu' → 'playing' (ADAPT: add your own screens/phases) */
    phase: 'loading' | 'playing';
    /** 0..1 progress of the critical-asset warm during 'loading' */
    loadProgress: number;
    /** Set by the host's onPause/onResume lifecycle hooks */
    paused: boolean;
    /** ADAPT: demo HUD value — replace with your game's UI-facing state */
    score: number;
    hp: number; coins: number; charge: number; zone: number;
    mode: 'ready' | 'play' | 'lost' | 'won';
    stopped: boolean; auto: boolean; muted: boolean;
    boss: number; bossPhase: number; bossGuard: boolean; bossWarning: string; powers: string; cue: string;
    kills: number; runSeconds: number;
    chapter: number; unlockedChapter: number;
    bank: number; pizzaUnlocked: boolean; friesUnlocked: boolean; hero: Hero;
    difficulty: Difficulty; music: boolean; radio: string;
    elevated: boolean;
    objective: 'defend'|'collect'|'done'; checkpoint: boolean;
    shopOpen: boolean; shopPage: ShopPage; arsenal: Arsenal; weapon: Weapon; ownedWeapons: WeaponStock;
    achievementProgress: AchievementProgress;
    gameMode: 'campaign' | 'survival';
    survival: { wave: number; score: number; enemiesDefeated: number; duration: number; submissionStatus: 'idle' | 'requesting' | 'submitting' | 'submitted' | 'rejected' | 'unavailable'; submissionMessage: string };
}

const listeners = new Set<() => void>();

let state: AppState = {
    phase: 'loading', chapter: 0, unlockedChapter: 0, bank: 0, pizzaUnlocked: false, friesUnlocked: false, hero: 'burger', difficulty:'arcade', music:true, radio:'',
    loadProgress: 0, elevated:false, objective: 'defend', checkpoint: false, shopOpen: false, shopPage:'weapons', arsenal: emptyArsenal, weapon:'standard', ownedWeapons:{spread:false,launcher:false}, achievementProgress: emptyAchievementProgress,
    gameMode: 'campaign', survival: { wave: 0, score: 0, enemiesDefeated: 0, duration: 0, submissionStatus: 'idle', submissionMessage: '' },
    paused: false,
    score: 0, hp: 100, coins: 0, charge: 0, zone: 0, mode: 'ready',
    stopped: false, auto: false, muted: false, boss: -1, bossPhase: 0, bossGuard: false, bossWarning: '', powers: '', cue: '', kills: 0, runSeconds: 0,
};

export const store = {
    /** Read the current state (from game code; in React use useStore). */
    get: (): AppState => state,
    /** Shallow-merge a partial update and notify React subscribers. */
    patch(partial: Partial<AppState>): void {
        state = { ...state, ...partial };
        for (const l of listeners) l();
    },
    subscribe(l: () => void): () => void {
        listeners.add(l);
        return () => listeners.delete(l);
    },
};

/**
 * React hook. IMPORTANT: the selector must return a primitive or a stable
 * reference (e.g. s => s.phase). Returning a fresh object/array each call
 * makes React re-render forever.
 */
export function useStore<T = AppState>(
    selector: (s: AppState) => T = (s) => s as unknown as T
): T {
    return useSyncExternalStore(store.subscribe, () => selector(state));
}
