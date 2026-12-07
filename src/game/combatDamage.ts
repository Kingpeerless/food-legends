import { powerBonus, weapons, type Arsenal, type Weapon } from './arsenal.ts';
export { bossDamage, enemyHealth, receivedDamage, type BossDamageContext } from './simulation/combatRules.ts';

/** Computes a hero shot's damage before any boss-specific guard reduction. */
export function playerShotDamage(
    baseDamage: number,
    arsenal: Arsenal,
    weapon: Weapon,
    doubleDamage: boolean,
): number {
    return baseDamage * powerBonus(arsenal) * weapons[weapon].damage * (doubleDamage ? 2 : 1);
}
