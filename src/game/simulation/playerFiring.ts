import { fireDelay, reachBonus, weapons, type Arsenal, type Weapon } from '../arsenal.ts';
import { playerShotDamage } from '../combatDamage.ts';
import type { Hero } from '../options.ts';

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export interface PlayerFiringTarget {
    x: number;
    y: number;
    height: number;
    isBoss: boolean;
}

export interface PlayerProjectileSpawn {
    x: number;
    y: number;
    dx: number;
    dy: number;
    damage: number;
    radius: number;
    weapon: Weapon;
    lifetime: number;
}

export interface ResolvePlayerFiringInput {
    x: number;
    y: number;
    facing: number;
    floor: number;
    hero: Hero;
    weapon: Weapon;
    arsenal: Arsenal;
    manual: boolean;
    aim: { x: number; y: number } | null;
    frenzy: boolean;
    rapid: boolean;
    doubleDamage: boolean;
    targets: readonly PlayerFiringTarget[];
}

export interface PlayerFiringResult {
    facing: number;
    aimSlope: number;
    weapon: Weapon;
    damage: number;
    cooldown: number;
    muzzleX: number;
    muzzleY: number;
    directTargetIndex: number | null;
    projectiles: PlayerProjectileSpawn[];
}

/**
 * Resolve one player firing decision without scene, rendering, input, or audio state.
 * The output contains the exact immediate hit or projectile spawns for this tick.
 */
export function resolvePlayerFiring(input: ResolvePlayerFiringInput): PlayerFiringResult {
    const weapon: Weapon = input.frenzy ? 'standard' : input.weapon;
    const weaponData = weapons[weapon];
    let facing = input.facing;
    let aimSlope = 0;

    if (input.manual && input.aim) {
        facing = input.aim.x >= input.x ? 1 : -1;
        aimSlope = clamp(
            (input.aim.y - (input.y - 39)) / Math.max(26, Math.abs(input.aim.x - input.x)),
            -2.5,
            2.5,
        );
    } else if (!input.manual || input.y < input.floor - 72) {
        let target: PlayerFiringTarget | undefined;
        for (const candidate of input.targets) {
            const distance = Math.abs(candidate.x - input.x);
            if (distance >= weaponData.aim * reachBonus(input.arsenal)) continue;
            if (input.manual && (candidate.x - input.x) * facing < -24) continue;
            if (!target || distance < Math.abs(target.x - input.x)) target = candidate;
        }
        if (target) {
            facing = target.x >= input.x ? 1 : -1;
            aimSlope = clamp(
                (target.y - (target.isBoss ? 75 : 31) - input.y + 39)
                    / Math.max(26, Math.abs(target.x - input.x)),
                input.y < input.floor - 72 ? -2.8 : -0.7,
                input.y < input.floor - 72 ? 2.8 : 0.7,
            );
        }
    }

    const muzzleX = input.x + facing * 58;
    const muzzleY = input.y - 40;
    const baseDamage = input.hero === 'pizza' ? 13 : input.hero === 'fries' ? 5 : 10;
    const damage = playerShotDamage(baseDamage, input.arsenal, weapon, input.doubleDamage);
    const closeTargetIndex = input.targets.findIndex((target) =>
        Math.abs(target.x - input.x) < 52
        && muzzleY > target.y - target.height
        && muzzleY < target.y
        && (target.x - input.x) * facing > -12,
    );
    const directTargetIndex = closeTargetIndex >= 0 && input.hero !== 'pizza' && weapon !== 'spread'
        ? closeTargetIndex
        : null;

    const projectileLifetime = 1.4 * reachBonus(input.arsenal) * weaponData.reach;
    const projectiles: PlayerProjectileSpawn[] = [];
    const muzzleAtShortOffset = Math.abs(aimSlope) > 0.65 || input.hero === 'pizza' || weapon === 'spread';
    const projectileX = muzzleAtShortOffset ? input.x + facing * 19 : muzzleX;

    if (directTargetIndex === null) {
        for (const offset of weaponData.spread) {
            const slope = aimSlope + offset;
            const speed = weaponData.velocity / Math.hypot(1, slope);
            projectiles.push({
                x: projectileX,
                y: muzzleY,
                dx: facing * speed,
                dy: slope * speed,
                damage,
                radius: weapon === 'spread' ? 6 : 10,
                weapon,
                lifetime: projectileLifetime,
            });
        }

        if (input.frenzy) {
            for (const spread of [-145, 145]) {
                projectiles.push({
                    x: muzzleX,
                    y: muzzleY,
                    dx: facing * 795,
                    dy: aimSlope * 750 + spread,
                    damage,
                    radius: 10,
                    weapon: 'standard',
                    lifetime: projectileLifetime,
                });
            }
        }
    }

    const baseCadence = input.frenzy
        ? 0.075
        : input.rapid
            ? (input.hero === 'fries' ? 0.065 : 0.085)
            : input.hero === 'pizza'
                ? 0.34
                : input.hero === 'fries'
                    ? 0.125
                    : 0.21;

    return {
        facing,
        aimSlope,
        weapon,
        damage,
        cooldown: baseCadence * fireDelay(input.arsenal) * weaponData.delay,
        muzzleX,
        muzzleY,
        directTargetIndex,
        projectiles,
    };
}
