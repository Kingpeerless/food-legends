declare const process: { env: Record<string, string | undefined> };

import {
  BOSS_ENCOUNTER_REPLAY_VERSION,
  GIANT_BARBELL_CHALLENGE,
  GIANT_BARBELL_STARTING_HEALTH,
  type BossEncounterResult,
} from '../src/game/simulation/bossEncounter.ts';

export const GIANT_BARBELL_CHALLENGE_TTL_SECONDS = 15 * 60;

export const GIANT_BARBELL_CHALLENGE_CONFIGURATION = Object.freeze({
  hero: 'burger',
  weapon: 'standard',
  difficulty: 'arcade',
  upgrades: Object.freeze({ power: 0, speed: 0, range: 0 }),
  arena: 'flat-v1',
});
export const GIANT_BARBELL_CONFIGURATION_ID = 'burger-standard-arcade-no-upgrades-flat-v1';

/** Achievement fields are derived only from trusted simulation output and fixed challenge identity. */
export function deriveBossAchievementFields(result: BossEncounterResult, replayVersion: number) {
  return {
    challenge: GIANT_BARBELL_CHALLENGE,
    configurationId: GIANT_BARBELL_CONFIGURATION_ID,
    bossDefeated: result.status === 'won' && result.bossHealth <= 0,
    noDamage: replayVersion === BOSS_ENCOUNTER_REPLAY_VERSION
      && result.playerHealth === GIANT_BARBELL_STARTING_HEALTH,
  } as const;
}

export interface GiantBarbellChallengeClaims {
  v: 1;
  challengeId: string;
  challenge: typeof GIANT_BARBELL_CHALLENGE;
  walletAddress: string;
  issuedAt: number;
  expiresAt: number;
  replayVersion: typeof BOSS_ENCOUNTER_REPLAY_VERSION;
  configuration: typeof GIANT_BARBELL_CHALLENGE_CONFIGURATION;
}

export interface IssuedGiantBarbellChallenge {
  challengeId: string;
  challenge: typeof GIANT_BARBELL_CHALLENGE;
  walletAddress: string;
  token: string;
  issuedAt: number;
  expiresAt: number;
  replayVersion: typeof BOSS_ENCOUNTER_REPLAY_VERSION;
  configuration: typeof GIANT_BARBELL_CHALLENGE_CONFIGURATION;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function hasStrongSecret(secret: unknown): secret is string {
  return typeof secret === 'string' && encoder.encode(secret).byteLength >= 32;
}

export function normalizeWalletAddress(value: unknown): string | null {
  if (typeof value !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(value)) return null;
  const normalized = value.toLowerCase();
  return normalized === '0x0000000000000000000000000000000000000000' ? null : normalized;
}

/** Canonical EIP-191 personal_sign message. It authorizes no transaction. */
export function getWalletChallengeMessage(token: string): string {
  return [
    'FOOD LEGENDS - GIANT BARBELL CHALLENGE',
    '',
    'Sign this message to prove ownership of the wallet for this challenge.',
    'This is an off-chain signature and does not authorize a transaction.',
    '',
    'Challenge token:',
    token,
  ].join('\n');
}

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodeBase64Url(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='));
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } catch {
    return null;
  }
}

async function importSigningKey(secret: string): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey(
    'raw',
    toArrayBuffer(encoder.encode(secret)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

async function sign(payload: string, secret: string): Promise<string> {
  const key = await importSigningKey(secret);
  const signature = await globalThis.crypto.subtle.sign('HMAC', key, toArrayBuffer(encoder.encode(payload)));
  return encodeBase64Url(new Uint8Array(signature));
}

async function verifySignature(payload: string, signature: string, secret: string): Promise<boolean> {
  const signatureBytes = decodeBase64Url(signature);
  if (!signatureBytes || signatureBytes.byteLength !== 32) return false;
  const key = await importSigningKey(secret);
  return globalThis.crypto.subtle.verify('HMAC', key, toArrayBuffer(signatureBytes), toArrayBuffer(encoder.encode(payload)));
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

export async function issueGiantBarbellChallenge(
  secret: string,
  walletAddress: string,
  nowMilliseconds = Date.now(),
): Promise<IssuedGiantBarbellChallenge> {
  const normalizedWallet = normalizeWalletAddress(walletAddress);
  if (!hasStrongSecret(secret)) throw new Error('BOSS_CHALLENGE_SECRET must contain at least 32 bytes');
  if (!normalizedWallet) throw new TypeError('A valid EVM wallet address is required');
  if (!Number.isFinite(nowMilliseconds) || nowMilliseconds < 0) throw new RangeError('Invalid challenge issue time');

  const issuedAt = Math.floor(nowMilliseconds / 1000);
  const claims: GiantBarbellChallengeClaims = {
    v: 1,
    challengeId: globalThis.crypto.randomUUID(),
    challenge: GIANT_BARBELL_CHALLENGE,
    walletAddress: normalizedWallet,
    issuedAt,
    expiresAt: issuedAt + GIANT_BARBELL_CHALLENGE_TTL_SECONDS,
    replayVersion: BOSS_ENCOUNTER_REPLAY_VERSION,
    configuration: GIANT_BARBELL_CHALLENGE_CONFIGURATION,
  };
  const payload = encodeBase64Url(encoder.encode(JSON.stringify(claims)));
  const token = `${payload}.${await sign(payload, secret)}`;

  return {
    challengeId: claims.challengeId,
    challenge: claims.challenge,
    walletAddress: claims.walletAddress,
    token,
    issuedAt: claims.issuedAt,
    expiresAt: claims.expiresAt,
    replayVersion: claims.replayVersion,
    configuration: claims.configuration,
  };
}

/** The token binds the canonical challenge configuration and wallet address. */
export async function verifyGiantBarbellChallengeToken(
  token: unknown,
  secret: string,
  nowMilliseconds = Date.now(),
): Promise<GiantBarbellChallengeClaims | null> {
  if (!hasStrongSecret(secret)
    || typeof token !== 'string'
    || token.length > 4096
    || !Number.isFinite(nowMilliseconds)
    || nowMilliseconds < 0) return null;

  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, providedSignature] = parts;
  const payloadBytes = decodeBase64Url(payload);
  if (!payloadBytes || !/^[A-Za-z0-9_-]{43}$/.test(providedSignature)) return null;
  if (!(await verifySignature(payload, providedSignature, secret))) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(decoder.decode(payloadBytes));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

  const claims = parsed as Record<string, unknown>;
  if (!hasExactKeys(claims, ['v', 'challengeId', 'challenge', 'walletAddress', 'issuedAt', 'expiresAt', 'replayVersion', 'configuration'])) return null;
  if (claims.v !== 1
    || claims.challenge !== GIANT_BARBELL_CHALLENGE
    || claims.replayVersion !== BOSS_ENCOUNTER_REPLAY_VERSION
    || typeof claims.challengeId !== 'string'
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(claims.challengeId)
    || normalizeWalletAddress(claims.walletAddress) !== claims.walletAddress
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
