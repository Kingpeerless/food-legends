import type { Difficulty } from '../options.ts';

export interface BossDamageContext {
    isBoss: boolean;
    isMiniBoss: boolean;
    difficulty: Difficulty;
    recovery: number;
}

/** Scales configured enemy health by the selected difficulty. */
export function enemyHealth(baseHealth: number, difficultyMultiplier: number): number {
    return Math.round(baseHealth * difficultyMultiplier);
}

/** Applies the existing guarded-boss reduction when the boss is not recovering. */
export function bossDamage(damage: number, context: BossDamageContext): number {
    const guarded = context.isBoss
        && !context.isMiniBoss
        && context.recovery <= 0
        && context.difficulty !== 'story'
        && damage < 70;
    return guarded ? Math.ceil(damage * 0.55) : damage;
}

/** Scales incoming damage, preserving the game's minimum one-point hit. */
export function receivedDamage(damage: number, difficultyMultiplier: number): number {
    return Math.max(1, Math.round(damage * difficultyMultiplier));
}
