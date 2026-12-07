import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  BOSS_ENCOUNTER_REPLAY_VERSION,
  GIANT_BARBELL_CHALLENGE,
} from '../src/game/simulation/bossEncounter.ts';

export const GIANT_BARBELL_CHALLENGE_TTL_SECONDS = 15 * 60;

export const GIANT_BARBELL_CHALLENGE_CONFIGURATION = Object.freeze({
  hero: 'burger',
  weapon: 'standard',
  difficulty: 'arcade',
  upgrades: Object.freeze({ power: 0, speed: 0, range: 0 }),
  arena: 'flat-v1',
});

export interface GiantBarbellChallengeClaims {
  v: 1;
  challengeId: string;
  challenge: typeof GIANT_BARBELL_CHALLENGE;
  issuedAt: number;
  expiresAt: number;
  replayVersion: typeof BOSS_ENCOUNTER_REPLAY_VERSION;
  configuration: typeof GIANT_BARBELL_CHALLENGE_CONFIGURATION;
}

export interface IssuedGiantBarbellChallenge {
  challengeId: string;
  challenge: typeof GIANT_BARBELL_CHALLENGE;
  token: string;
  issuedAt: number;
  expiresAt: number;
  replayVersion: typeof BOSS_ENCOUNTER_REPLAY_VERSION;
  configuration: typeof GIANT_BARBELL_CHALLENGE_CONFIGURATION;
}

function hasStrongSecret(secret: unknown): secret is string {
  return typeof secret === 'string' && Buffer.byteLength(secret, 'utf8') >= 32;
}

function encode(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64url');
}

function sign(payload: string, secret: string): Buffer {
  return createHmac('sha256', secret).update(payload).digest();
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}

function matchesCanonicalConfiguration(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const configuration = value as Record<string, unknown>;
  if (!hasExactKeys(configuration, ['hero', 'weapon', 'difficulty', 'upgrades', 'arena'])) return false;
  if (configuration.hero !== GIANT_BARBELL_CHALLENGE_CONFIGURATION.hero
    || configuration.weapon !== GIANT_BARBELL_CHALLENGE_CONFIGURATION.weapon
    || configuration.difficulty !== GIANT_BARBELL_CHALLENGE_CONFIGURATION.difficulty
    || configuration.arena !== GIANT_BARBELL_CHALLENGE_CONFIGURATION.arena) return false;

  const upgrades = configuration.upgrades;
  if (!upgrades || typeof upgrades !== 'object' || Array.isArray(upgrades)) return false;
  const levels = upgrades as Record<string, unknown>;
  return hasExactKeys(levels, ['power', 'speed', 'range'])
    && levels.power === 0
    && levels.speed === 0
    && levels.range === 0;
}

/**
 * Create a short-lived, signed challenge envelope.
 * The signature prevents clients from changing the challenge ID, expiry, or setup.
 */
export function issueGiantBarbellChallenge(
  secret: string,
  nowMilliseconds = Date.now(),
): IssuedGiantBarbellChallenge {
  if (!hasStrongSecret(secret)) throw new Error('BOSS_CHALLENGE_SECRET must contain at least 32 bytes');
  if (!Number.isFinite(nowMilliseconds) || nowMilliseconds < 0) throw new RangeError('Invalid challenge issue time');

  const issuedAt = Math.floor(nowMilliseconds / 1000);
  const claims: GiantBarbellChallengeClaims = {
    v: 1,
    challengeId: randomUUID(),
    challenge: GIANT_BARBELL_CHALLENGE,
    issuedAt,
    expiresAt: issuedAt + GIANT_BARBELL_CHALLENGE_TTL_SECONDS,
    replayVersion: BOSS_ENCOUNTER_REPLAY_VERSION,
    configuration: GIANT_BARBELL_CHALLENGE_CONFIGURATION,
  };
  const payload = encode(JSON.stringify(claims));
  const token = `${payload}.${sign(payload, secret).toString('base64url')}`;

  return {
    challengeId: claims.challengeId,
    challenge: claims.challenge,
    token,
    issuedAt: claims.issuedAt,
    expiresAt: claims.expiresAt,
    replayVersion: claims.replayVersion,
    configuration: claims.configuration,
  };
}

/**
 * Validate a server-signed challenge without trusting client-supplied config.
 * Tokens are stateless and reusable until expiry; one-time consumption requires
 * a persistent nonce store or an on-chain claim nonce in the later claim phase.
 */
export function verifyGiantBarbellChallengeToken(
  token: unknown,
  secret: string,
  nowMilliseconds = Date.now(),
): GiantBarbellChallengeClaims | null {
  if (!hasStrongSecret(secret)
    || typeof token !== 'string'
    || token.length > 2048
    || !Number.isFinite(nowMilliseconds)
    || nowMilliseconds < 0) return null;

  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, providedSignature] = parts;
  if (!/^[A-Za-z0-9_-]+$/.test(payload) || !/^[A-Za-z0-9_-]{43}$/.test(providedSignature)) return null;

  let signature: Buffer;
  try {
    signature = Buffer.from(providedSignature, 'base64url');
  } catch {
    return null;
  }
  const expectedSignature = sign(payload, secret);
  if (signature.length !== expectedSignature.length || !timingSafeEqual(signature, expectedSignature)) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

  const claims = parsed as Record<string, unknown>;
  if (!hasExactKeys(claims, ['v', 'challengeId', 'challenge', 'issuedAt', 'expiresAt', 'replayVersion', 'configuration'])) return null;
  if (claims.v !== 1
    || claims.challenge !== GIANT_BARBELL_CHALLENGE
    || claims.replayVersion !== BOSS_ENCOUNTER_REPLAY_VERSION
    || typeof claims.challengeId !== 'string'
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(claims.challengeId)
    || !Number.isInteger(claims.issuedAt)
    || !Number.isInteger(claims.expiresAt)
    || !matchesCanonicalConfiguration(claims.configuration)) return null;

  const now = Math.floor(nowMilliseconds / 1000);
  const issuedAt = claims.issuedAt as number;
  const expiresAt = claims.expiresAt as number;
  if (issuedAt > now + 30
    || expiresAt <= now
    || expiresAt !== issuedAt + GIANT_BARBELL_CHALLENGE_TTL_SECONDS) return null;

  return claims as unknown as GiantBarbellChallengeClaims;
}

export function getBossChallengeSecret(): string | null {
  const secret = process.env.BOSS_CHALLENGE_SECRET;
  return hasStrongSecret(secret) ? secret : null;
}
