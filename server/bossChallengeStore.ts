declare const process: { env: Record<string, string | undefined> };
import { neon } from '@neondatabase/serverless';
import {
  BOSS_ENCOUNTER_REPLAY_VERSION,
  GIANT_BARBELL_CHALLENGE,
  GIANT_BARBELL_STARTING_HEALTH,
} from '../src/game/simulation/bossEncounter.ts';
import { GIANT_BARBELL_CONFIGURATION_ID } from './bossChallenge.ts';
export type ChallengeClaimResult = { claimed: true; attempts: number } | { claimed: false; reason: 'not_found' | 'expired' | 'consumed' | 'busy' | 'attempt_limit' | 'locked' };
export interface VerifiedBossRunResult {
  ticks: number;
  playerHealth: number;
  phase: number;
  replayVersion: number;
  challenge: typeof GIANT_BARBELL_CHALLENGE;
  configurationId: typeof GIANT_BARBELL_CONFIGURATION_ID;
  bossDefeated: boolean;
  noDamage: boolean;
}
export interface VerifiedLeaderboardEntry {
  rank: number;
  walletAddress: string;
  ticks: number;
  playerHealth: number;
  phase: number;
  replayVersion: number;
  verifiedAt: string;
}
export interface ChallengeStoreAdapter {
  persistIssuedChallenge(id: string, token: string, walletAddress: string, issuedAt: number, expiresAt: number): Promise<void>;
  claimChallenge(id: string, token: string, walletAddress: string): Promise<ChallengeClaimResult>;
  finishChallenge(id: string, succeeded: boolean, verifiedRun?: VerifiedBossRunResult): Promise<boolean>;
  getVerifiedLeaderboard(limit: number): Promise<VerifiedLeaderboardEntry[]>;
}
let testAdapter: ChallengeStoreAdapter | null = null;
export function setChallengeStoreAdapterForTests(adapter: ChallengeStoreAdapter | null): void { testAdapter = adapter; }
function getSql() {
  const url = process.env.FOOD_LEGENDS_DATABASE_URL;
  if (typeof url !== 'string' || !url.startsWith('postgresql://')) throw new Error('FOOD_LEGENDS_DATABASE_URL is not configured');
  return neon(url);
}
async function hashToken(token: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}
export async function persistIssuedChallenge(id: string, token: string, walletAddress: string, issuedAt: number, expiresAt: number): Promise<void> {
  if (testAdapter) return testAdapter.persistIssuedChallenge(id, token, walletAddress, issuedAt, expiresAt);
  const sql = getSql();
  await sql.query('INSERT INTO public.boss_challenges (challenge_id, token_hash, wallet_address, issued_at, expires_at) VALUES ($1::uuid, $2, $3, to_timestamp($4), to_timestamp($5))', [id, await hashToken(token), walletAddress, issuedAt, expiresAt]);
  try { await sql.query("DELETE FROM public.boss_challenges WHERE expires_at < now() - interval '24 hours'"); } catch { /* best-effort cleanup */ }
}
export async function claimChallenge(id: string, token: string, walletAddress: string): Promise<ChallengeClaimResult> {
  if (testAdapter) return testAdapter.claimChallenge(id, token, walletAddress);
  const sql = getSql(); const hash = await hashToken(token);
  const claimed = await sql.query("UPDATE public.boss_challenges SET status='processing', attempts=attempts+1, processing_until=now()+interval '45 seconds' WHERE challenge_id=$1::uuid AND token_hash=$2 AND wallet_address=$3 AND expires_at>now() AND attempts<5 AND (status='issued' OR (status='processing' AND processing_until<now())) RETURNING attempts", [id, hash, walletAddress]) as Array<{attempts:number}>;
  if (claimed.length) return {claimed:true, attempts:Number(claimed[0].attempts)};
  const rows = await sql.query('SELECT status, expires_at, attempts FROM public.boss_challenges WHERE challenge_id=$1::uuid AND token_hash=$2 AND wallet_address=$3 LIMIT 1', [id, hash, walletAddress]) as Array<{status:string;expires_at:string;attempts:number}>;
  if (!rows.length) return {claimed:false,reason:'not_found'};
  const row=rows[0];
  if (new Date(row.expires_at).getTime()<=Date.now()) return {claimed:false,reason:'expired'};
  if (Number(row.attempts)>=5 || row.status==='locked') return {claimed:false,reason:'attempt_limit'};
  if (row.status==='consumed') return {claimed:false,reason:'consumed'};
  if (row.status==='processing') return {claimed:false,reason:'busy'};
  return {claimed:false,reason:'locked'};
}
export function isValidVerifiedRun(value: VerifiedBossRunResult | undefined): value is VerifiedBossRunResult {
  return !!value
    && Number.isInteger(value.ticks) && value.ticks >= 1 && value.ticks <= 7200
    && Number.isInteger(value.playerHealth) && value.playerHealth > 0 && value.playerHealth <= GIANT_BARBELL_STARTING_HEALTH
    && Number.isInteger(value.phase) && value.phase >= 1 && value.phase <= 2
    && value.replayVersion === BOSS_ENCOUNTER_REPLAY_VERSION
    && value.challenge === GIANT_BARBELL_CHALLENGE
    && value.configurationId === GIANT_BARBELL_CONFIGURATION_ID
    && value.bossDefeated === true
    && value.noDamage === (value.playerHealth === GIANT_BARBELL_STARTING_HEALTH);
}

export async function finishChallenge(
  id: string,
  succeeded: boolean,
  verifiedRun?: VerifiedBossRunResult,
): Promise<boolean> {
  if (testAdapter) return testAdapter.finishChallenge(id, succeeded, verifiedRun);
  const sql = getSql();

  if (!succeeded) {
    const rows = await sql.query(
      "UPDATE public.boss_challenges SET status=CASE WHEN attempts>=5 THEN 'locked' ELSE 'issued' END, consumed_at=NULL, processing_until=NULL WHERE challenge_id=$1::uuid AND status='processing' RETURNING challenge_id",
      [id],
    ) as Array<{ challenge_id: string }>;
    return rows.length > 0;
  }

  if (!isValidVerifiedRun(verifiedRun)) {
    throw new TypeError('A valid server-verified run result is required to consume a challenge');
  }

  // One statement makes challenge consumption and leaderboard persistence atomic.
  const rows = await sql.query(
    `WITH consumed AS (
      UPDATE public.boss_challenges
      SET status='consumed', consumed_at=now(), processing_until=NULL
      WHERE challenge_id=$1::uuid AND status='processing' AND expires_at>now()
      RETURNING challenge_id, wallet_address
    ),
    recorded AS (
      INSERT INTO public.boss_verified_runs
        (challenge_id, wallet_address, ticks, player_health, phase, replay_version,
         challenge, configuration_id, boss_defeated, no_damage)
      SELECT challenge_id, wallet_address, $2, $3, $4, $5, $6, $7, $8, $9
      FROM consumed
      RETURNING challenge_id
    )
    SELECT EXISTS (SELECT 1 FROM consumed) AND EXISTS (SELECT 1 FROM recorded) AS completed`,
    [id, verifiedRun.ticks, verifiedRun.playerHealth, verifiedRun.phase, verifiedRun.replayVersion,
      verifiedRun.challenge, verifiedRun.configurationId, verifiedRun.bossDefeated, verifiedRun.noDamage],
  ) as Array<{ completed: boolean }>;
  return rows.length > 0 && rows[0].completed === true;
}

export async function getVerifiedLeaderboard(limit: number): Promise<VerifiedLeaderboardEntry[]> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new RangeError('Leaderboard limit must be between 1 and 50');
  }
  if (testAdapter) return testAdapter.getVerifiedLeaderboard(limit);

  const sql = getSql();
  const rows = await sql.query(
    `WITH best_per_wallet AS (
      SELECT DISTINCT ON (wallet_address)
        wallet_address, ticks, player_health, phase, replay_version, verified_at
      FROM public.boss_verified_runs
      ORDER BY wallet_address, ticks ASC, player_health DESC, verified_at ASC, challenge_id ASC
    ),
    ranked AS (
      SELECT
        row_number() OVER (ORDER BY ticks ASC, player_health DESC, verified_at ASC, wallet_address ASC) AS rank,
        wallet_address, ticks, player_health, phase, replay_version, verified_at
      FROM best_per_wallet
    )
    SELECT rank, wallet_address, ticks, player_health, phase, replay_version, verified_at
    FROM ranked
    ORDER BY rank
    LIMIT $1`,
    [limit],
  ) as Array<{
    rank: number | string;
    wallet_address: string;
    ticks: number | string;
    player_health: number | string;
    phase: number | string;
    replay_version: number | string;
    verified_at: string;
  }>;

  return rows.map(row => ({
    rank: Number(row.rank),
    walletAddress: row.wallet_address,
    ticks: Number(row.ticks),
    playerHealth: Number(row.player_health),
    phase: Number(row.phase),
    replayVersion: Number(row.replay_version),
    verifiedAt: row.verified_at,
  }));
}
