import type { Difficulty } from '../options.ts';
import { bossDamage } from '../combatDamage.ts';

export interface EnemyHitInput {
  health: number;
  damage: number;
  isBoss: boolean;
  isMiniBoss: boolean;
  difficulty: Difficulty;
  recovery: number;
  phase: number;
  phaseTransitionThreshold: number;
}

export interface EnemyHitResult {
  health: number;
  appliedDamage: number;
  guarded: boolean;
  defeated: boolean;
  phase: number;
  phaseChanged: boolean;
}

/** Pure combat transition shared by the rendered game and future replay verifier. */
export function resolveEnemyHit(input: EnemyHitInput): EnemyHitResult {
  const appliedDamage = bossDamage(input.damage, {
    isBoss: input.isBoss,
    isMiniBoss: input.isMiniBoss,
    difficulty: input.difficulty,
    recovery: input.recovery,
  });
  const health = input.health - appliedDamage;
  const phaseChanged = input.isBoss
    && !input.isMiniBoss
    && input.phase === 1
    && health > 0
    && health <= input.phaseTransitionThreshold;

  return {
    health,
    appliedDamage,
    guarded: appliedDamage < input.damage,
    defeated: health <= 0,
    phase: phaseChanged ? 2 : input.phase,
    phaseChanged,
  };
}
