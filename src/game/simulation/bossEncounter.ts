import { chapters, type Attack } from '../campaign.ts';
import { emptyArsenal } from '../arsenal.ts';
import { difficulty, heroes } from '../options.ts';
import { receivedDamage } from '../combatDamage.ts';
import { resolveBossAttack, prepareBossAttack, resolveBossDashRecovery } from './bossCombat.ts';
import { resolveBossHit } from './bossHit.ts';
import { resolvePlayerFiring } from './playerFiring.ts';
import { advanceBossDash, advanceBossPursuit } from './bossMovement.ts';
import { advancePlayerGravity, advancePlayerHorizontal, resolvePlayerJump } from './playerMotion.ts';
import { advanceProjectile, isProjectileOutOfBounds, projectileHitsPlayer } from './projectiles.ts';

export const GIANT_BARBELL_CHALLENGE = 'giant-barbell-arcade-v1';
export const BOSS_ENCOUNTER_REPLAY_VERSION = 1;
export const BOSS_ENCOUNTER_MAX_TICKS = 60 * 120;

const DT = 1 / 60;
const WORLD_WIDTH = 1152;
const FLOOR = 530;
const ARENA_LEFT = 112;
const ARENA_RIGHT = WORLD_WIDTH - 112;
const PLAYER_START_X = 250;
const BOSS_START_X = WORLD_WIDTH - 260;
const BOSS_WIDTH = 83;
const BOSS_HEIGHT = 172;
const BOSS_MAX_HEALTH = chapters[0].hp;
const PLAYER_MAX_HEALTH = heroes.burger.hp + difficulty.arcade.health;
export const GIANT_BARBELL_STARTING_HEALTH = PLAYER_MAX_HEALTH;
const PLAYER_GROUND_SPEED = 325;
const PLAYER_AIR_SPEED = 303;
const PLAYER_DAMAGE_INVULNERABILITY = 1.05;
const BOSS_DASH_SPEED = 640;
const BOSS_DASH_CONTACT_RANGE = 104;
const BOSS_DASH_CONTACT_DAMAGE = 25;
const BOSS_PROJECTILE_LIFETIME = 2.4;

export interface BossEncounterInputFrame {
  move: -1 | 0 | 1;
  jump: boolean;
  fire: boolean;
}

export interface BossEncounterReplay {
  version: typeof BOSS_ENCOUNTER_REPLAY_VERSION;
  challenge: typeof GIANT_BARBELL_CHALLENGE;
  frames: readonly BossEncounterInputFrame[];
}

export type BossEncounterStatus = 'won' | 'lost' | 'incomplete' | 'invalid';

export interface BossEncounterResult {
  status: BossEncounterStatus;
  reason: string;
  ticks: number;
  bossHealth: number;
  playerHealth: number;
  phase: number;
}

interface SimProjectile {
  x: number;
  y: number;
  dx: number;
  dy: number;
  ttl: number;
  radius: number;
  damage: number;
  enemy: boolean;
}

interface BossState {
  x: number;
  health: number;
  face: number;
  phase: number;
  pattern: number;
  wait: number;
  warning: number;
  prepared: ReturnType<typeof prepareBossAttack> | null;
  dash: number;
  recovery: number;
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}

function validateReplay(value: unknown): value is BossEncounterReplay {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const replay = value as Record<string, unknown>;
  if (!hasExactKeys(replay, ['version', 'challenge', 'frames'])) return false;
  if (replay.version !== BOSS_ENCOUNTER_REPLAY_VERSION || replay.challenge !== GIANT_BARBELL_CHALLENGE) return false;
  if (!Array.isArray(replay.frames) || replay.frames.length < 1 || replay.frames.length > BOSS_ENCOUNTER_MAX_TICKS) return false;

  for (let index = 0; index < replay.frames.length; index += 1) {
    if (!(index in replay.frames)) return false;
    const frame = replay.frames[index];
    if (!frame || typeof frame !== 'object' || Array.isArray(frame)) return false;
    const input = frame as Record<string, unknown>;
    if (!hasExactKeys(input, ['move', 'jump', 'fire'])) return false;
    if (input.move !== -1 && input.move !== 0 && input.move !== 1) return false;
    if (typeof input.jump !== 'boolean' || typeof input.fire !== 'boolean') return false;
  }

  return true;
}

function invalidResult(reason: string): BossEncounterResult {
  return {
    status: 'invalid',
    reason,
    ticks: 0,
    bossHealth: BOSS_MAX_HEALTH,
    playerHealth: PLAYER_MAX_HEALTH,
    phase: 1,
  };
}

/**
 * Deterministically replays a bounded, input-only challenge against Giant Barbell.
 * The challenge configuration is fixed in trusted code: Burger, Standard weapon,
 * empty upgrades, Arcade difficulty, flat arena, and chapter-one boss stats.
 * This function deliberately does not accept client-supplied health, loadout,
 * difficulty, boss state, or outcome data.
 *
 * This is a standalone boss challenge, not proof of completing the campaign.
 */
export function simulateGiantBarbellEncounter(value: unknown): BossEncounterResult {
  if (!validateReplay(value)) return invalidResult('invalid_replay_shape');

  const attacks: readonly Attack[] = chapters[0].attacks;
  let playerX = PLAYER_START_X;
  let playerY = FLOOR;
  let playerVelocityX = 0;
  let playerVelocityY = 0;
  let grounded = true;
  let jumpBuffer = 0;
  let coyote = 0;
  let airJump = true;
  let jumpHeld = false;
  let playerHealth = PLAYER_MAX_HEALTH;
  let playerInvulnerability = 0;
  let fireCooldown = 0;

  const boss: BossState = {
    x: BOSS_START_X,
    health: BOSS_MAX_HEALTH,
    face: -1,
    phase: 1,
    pattern: 0,
    wait: 1.9,
    warning: 0,
    prepared: null,
    dash: 0,
    recovery: 0,
  };
  const projectiles: SimProjectile[] = [];

  const takePlayerDamage = (damage: number) => {
    if (playerInvulnerability > 0 || playerHealth <= 0) return;
    playerHealth = Math.max(0, playerHealth - receivedDamage(damage, difficulty.arcade.damage));
    playerInvulnerability = PLAYER_DAMAGE_INVULNERABILITY;
  };

  const hitBoss = (damage: number, source: Parameters<typeof resolveBossHit>[0]['source']) => {
    if (boss.health <= 0) return;
    const result = resolveBossHit({
      source,
      target: { x: boss.x, y: FLOOR, width: BOSS_WIDTH, height: BOSS_HEIGHT },
      health: boss.health,
      damage,
      isMiniBoss: false,
      difficulty: 'arcade',
      recovery: boss.recovery,
      phase: boss.phase,
      phaseTransitionThreshold: BOSS_MAX_HEALTH * 0.5,
    });
    if (!result.collided || !result.hit) return;
    boss.health = result.hit.health;
    if (result.hit.phaseChanged) {
      boss.phase = result.hit.phase;
      boss.warning = 0;
      boss.prepared = null;
      boss.dash = 0;
      boss.wait = 1.12;
      boss.recovery = 0.9;
      boss.pattern = attacks.length - 1;
    }
  };

  for (let tick = 0; tick < value.frames.length; tick += 1) {
    const input = value.frames[tick];
    const tickNumber = tick + 1;

    fireCooldown = Math.max(0, fireCooldown - DT);
    playerInvulnerability = Math.max(0, playerInvulnerability - DT);
    boss.recovery = Math.max(0, boss.recovery - DT);

    const pressedJump = input.jump && !jumpHeld;
    jumpHeld = input.jump;
    if (pressedJump) jumpBuffer = 0.12;

    const jump = resolvePlayerJump({ jumpBuffer, grounded, coyote, airJump }, DT, false);
    jumpBuffer = jump.jumpBuffer;
    coyote = jump.coyote;
    airJump = jump.airJump;
    if (jump.jumped) {
      playerVelocityY = jump.velocity;
      grounded = false;
    }

    const horizontal = advancePlayerHorizontal({
      x: playerX,
      velocity: playerVelocityX,
      direction: input.move,
      grounded,
      deltaSeconds: DT,
      groundSpeed: PLAYER_GROUND_SPEED,
      airSpeed: PLAYER_AIR_SPEED,
      minX: ARENA_LEFT + 28,
      maxX: ARENA_RIGHT - 28,
    });
    playerX = horizontal.x;
    playerVelocityX = horizontal.velocity;

    if (!grounded) {
      const vertical = advancePlayerGravity(playerY, playerVelocityY, DT);
      playerY = vertical.y;
      playerVelocityY = vertical.velocity;
      if (playerY >= FLOOR) {
        playerY = FLOOR;
        playerVelocityY = 0;
        grounded = true;
        coyote = 0.10;
        airJump = true;
      }
    }

    if (input.fire && fireCooldown <= 0) {
      const firing = resolvePlayerFiring({
        x: playerX,
        y: playerY,
        facing: boss.x >= playerX ? 1 : -1,
        floor: FLOOR,
        hero: 'burger',
        weapon: 'standard',
        arsenal: emptyArsenal,
        manual: false,
        aim: null,
        frenzy: false,
        rapid: false,
        doubleDamage: false,
        targets: [{ x: boss.x, y: FLOOR, height: BOSS_HEIGHT, isBoss: true }],
      });
      fireCooldown = firing.cooldown;
      if (firing.directTargetIndex !== null) {
        hitBoss(firing.damage, { type: 'direct' });
      } else {
        for (const shot of firing.projectiles) {
          projectiles.push({
            x: shot.x,
            y: shot.y,
            dx: shot.dx,
            dy: shot.dy,
            ttl: shot.lifetime,
            radius: shot.radius,
            damage: shot.damage,
            enemy: false,
          });
        }
      }
    }

    for (let index = projectiles.length - 1; index >= 0; index -= 1) {
      const projectile = projectiles[index];
      const motion = advanceProjectile(projectile, DT);
      projectile.x = motion.x;
      projectile.y = motion.y;
      projectile.ttl = motion.ttl;

      if (motion.canCollide && projectile.enemy) {
        if (projectileHitsPlayer(
          { x: projectile.x, y: projectile.y, radius: projectile.radius },
          { x: playerX, y: playerY },
          true,
        )) {
          takePlayerDamage(projectile.damage);
          projectile.ttl = 0;
        }
      } else if (motion.canCollide && !projectile.enemy) {
        const previousHealth = boss.health;
        hitBoss(projectile.damage, {
          type: 'projectile',
          projectile: { x: projectile.x, y: projectile.y, radius: projectile.radius },
        });
        if (boss.health !== previousHealth) projectile.ttl = 0;
      }

      if (projectile.ttl <= 0
        || isProjectileOutOfBounds(projectile.y, FLOOR)
        || projectile.x < ARENA_LEFT - 100
        || projectile.x > ARENA_RIGHT + 100) {
        projectiles.splice(index, 1);
      }
    }

    if (boss.health <= 0) {
      return { status: 'won', reason: 'boss_defeated', ticks: tickNumber, bossHealth: boss.health, playerHealth, phase: boss.phase };
    }
    if (playerHealth <= 0) {
      return { status: 'lost', reason: 'player_defeated', ticks: tickNumber, bossHealth: boss.health, playerHealth, phase: boss.phase };
    }

    if (boss.dash > 0) {
      const dash = advanceBossDash({
        x: boss.x,
        dash: boss.dash,
        face: boss.face,
        deltaSeconds: DT,
        speed: BOSS_DASH_SPEED,
        playerX,
        playerY,
        floor: FLOOR,
        contactRange: BOSS_DASH_CONTACT_RANGE,
        contactDamage: BOSS_DASH_CONTACT_DAMAGE,
      });
      boss.x = Math.max(ARENA_LEFT + 34, Math.min(ARENA_RIGHT - 34, dash.x));
      boss.dash = Math.max(0, dash.dash);
      if (dash.contactDamage > 0) takePlayerDamage(dash.contactDamage);
      if (dash.finished) {
        const recovery = resolveBossDashRecovery('arcade', boss.phase);
        boss.recovery = recovery.recovery;
        boss.wait = recovery.wait;
      }
    } else if (boss.warning > 0 && boss.prepared) {
      boss.warning = Math.max(0, boss.warning - DT);
      if (boss.warning <= 0) {
        const resolution = resolveBossAttack({
          attack: boss.prepared.attack,
          pattern: boss.pattern,
          attacks,
          difficulty: 'arcade',
          phase: boss.phase,
          miniboss: false,
          bossX: boss.x,
          bossY: FLOOR,
          face: boss.face,
          floor: FLOOR,
          arenaLeft: ARENA_LEFT,
          arenaRight: ARENA_RIGHT,
          plateMarks: boss.prepared.plateMarks,
          aimSlope: boss.prepared.aimSlope,
        });
        for (const shot of resolution.projectiles) {
          projectiles.push({ ...shot, ttl: BOSS_PROJECTILE_LIFETIME, enemy: true });
        }
        boss.pattern = resolution.nextPattern;
        boss.recovery = resolution.recovery;
        boss.wait = resolution.wait;
        boss.dash = resolution.dashSeconds;
        boss.prepared = null;
      }
    } else {
      const pursuit = advanceBossPursuit({
        bossX: boss.x,
        playerX,
        speed: 72,
        deltaSeconds: DT,
        preferredRange: 360,
        backoffDistance: 150,
      });
      boss.x = Math.max(ARENA_LEFT + 34, Math.min(ARENA_RIGHT - 34, pursuit.x));
      boss.face = pursuit.face;
      boss.wait = Math.max(0, boss.wait - DT);
      if (boss.wait <= 0) {
        boss.prepared = prepareBossAttack({
          attacks,
          pattern: boss.pattern,
          difficulty: 'arcade',
          phase: boss.phase,
          miniboss: false,
          story: false,
          bossX: boss.x,
          bossY: FLOOR,
          face: boss.face,
          playerX,
          playerY,
          playerVelocity: playerVelocityX,
          arenaLeft: ARENA_LEFT,
          arenaRight: ARENA_RIGHT,
        });
        boss.warning = boss.prepared.warning;
      }
    }
  }

  return {
    status: 'incomplete',
    reason: 'boss_not_defeated_within_replay',
    ticks: value.frames.length,
    bossHealth: boss.health,
    playerHealth,
    phase: boss.phase,
  };
}
