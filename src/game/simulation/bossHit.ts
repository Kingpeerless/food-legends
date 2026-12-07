import type { Difficulty } from '../options.ts';
import { resolveEnemyHit, type EnemyHitResult } from './combat.ts';
import { projectileHitsEnemy, type EnemyProjectileTarget, type ProjectileCircle } from './projectiles.ts';

export type BossHitSource =
    | { type: 'direct' }
    | { type: 'projectile'; projectile: ProjectileCircle; alreadyHit?: boolean };

export interface ResolveBossHitInput {
    source: BossHitSource;
    target: EnemyProjectileTarget;
    health: number;
    damage: number;
    isMiniBoss: boolean;
    difficulty: Difficulty;
    recovery: number;
    phase: number;
    phaseTransitionThreshold: number;
}

export interface BossHitResolution {
    collided: boolean;
    hit: EnemyHitResult | null;
}

/** Resolve a boss impact, including the existing hitbox gate and boss damage/phase rules. */
export function resolveBossHit(input: ResolveBossHitInput): BossHitResolution {
    const collided = input.source.type === 'direct'
        || projectileHitsEnemy(input.source.projectile, input.target, input.source.alreadyHit ?? false);

    if (!collided) return { collided: false, hit: null };

    return {
        collided: true,
        hit: resolveEnemyHit({
            health: input.health,
            damage: input.damage,
            isBoss: true,
            isMiniBoss: input.isMiniBoss,
            difficulty: input.difficulty,
            recovery: input.recovery,
            phase: input.phase,
            phaseTransitionThreshold: input.phaseTransitionThreshold,
        }),
    };
}
