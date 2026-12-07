import type { Arsenal, Weapon } from '../arsenal.ts';
import type { Difficulty, Hero } from '../options.ts';

export const REPLAY_FORMAT_VERSION = 1;
export const REPLAY_SIMULATION_VERSION = 'food-legends-fixed-60-v1';
export const MAX_REPLAY_EVENTS = 24_000;
export const MAX_REPLAY_TICKS = 108_000;

export type ReplayControlAction = 'left' | 'right' | 'jump' | 'fire';
export type ReplayDiscreteAction = 'blast' | 'drop';
export type ReplayOutcomeHint = 'boss_defeated' | 'chapter_complete' | 'player_lost' | 'abandoned';
export type ReplayStatus = 'recording' | 'completed' | 'aborted' | 'overflowed';

export interface ReplayRunConfig {
    mode: 'campaign';
    chapterIndex: number;
    hero: Hero;
    difficulty: Difficulty;
    weapon: Weapon;
    arsenal: Arsenal;
    startingHealth: number;
    initialAuto: boolean;
}

export type ReplayEvent =
    | { tick: number; sequence: number; type: 'control'; action: ReplayControlAction; down: boolean; source: string }
    | { tick: number; sequence: number; type: 'aim'; x: number; y: number }
    | { tick: number; sequence: number; type: 'auto'; enabled: boolean }
    | { tick: number; sequence: number; type: 'action'; action: ReplayDiscreteAction }
    | { tick: number; sequence: number; type: 'clear' };

export interface RunReplay {
    formatVersion: number;
    simulationVersion: string;
    runId: string;
    config: ReplayRunConfig;
    events: ReplayEvent[];
    status: ReplayStatus;
    endTick: number | null;
    outcomeHi¶»§q«^