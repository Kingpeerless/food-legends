declare const process: { env: Record<string, string | undefined> };
import { neon } from '@neondatabase/serverless';
import {
  BOSS_ENCOUNTER_REPLAY_VERSION,
  GIANT_BARBELL_CHALLENGE,
} from '../src/game/simulation/bossEncounter.ts';
import { GIANT_BARBELL_CONFIGURATION_ID } from './bossChallenge.ts';

export type AttestationIssueResult =
  | { status: 'issued' | 'existing'; nonce: string; deadline: number; signature: `0x${string}` }
  | { status: 'ineligible' | 'duplicate' };

export interface NftClaimAttestationStore {
  isEligible(challengeId: string, recipient: string): Promise<boolean>;
  findLatestEligibleRun(recipient: string): Promise<{ challengeId: string } | null>;
  issueIfEligible(
    challengeId: string,
    recipient: string,
    nonce: string,
    deadline: number,
    signature: `0x${string}`,
  ): Promise<AttestationIssueResult>;
}

let testAdapter: NftClaimAttestationStore | null = null;

export function setNftClaimAttestationStoreForTests(adapter: NftClaimAttestationStore | null): void {
  testAdapter = adapter;
}

function getSql() {
  const url = process.env.FOOD_LEGENDS_DATABASE_URL;
  if (typeof url !== 'string' || !url.startsWith('postgresql://')) {
    throw new Error('FOOD_LEGENDS_DATABASE_URL is not configured');
  }
  return neon(url);
}

export async function issueNftClaimAttestationIfEligible(
  challengeId: string,
  recipient: string,
  nonce: string,
  deadline: number,
  signature: `0x${string}`,
): Promise<AttestationIssueResult> {
  if (testAdapter) return testAdapter.issueIfEligible(challengeId, recipient, nonce, deadline, signature);

  const sql = getSql();
  const rows = await sql.query(
    `WITH eligible_run AS (
      SELECT challenge_id
      FROM public.boss_verified_runs
      WHERE challenge_id = $1::uuid
        AND wallet_address = $2
        AND boss_defeated IS TRUE
        AND no_damage IS TRUE
        AND replay_version = $5
        AND challenge = $6
        AND configuration_id = $7
      LIMIT 1
    ), issued AS (
      INSERT INTO public.food_legends_nft_attestation_issuances
        (recipient, challenge_id, nonce, deadline, signature)
      SELECT $2, challenge_id, $3::numeric, $4, $8
      FROM eligible_run
      ON CONFLICT (recipient) DO UPDATE
        SET challenge_id=EXCLUDED.challenge_id, nonce=EXCLUDED.nonce,
            deadline=EXCLUDED.deadline, signature=EXCLUDED.signature, issued_at=now()
        WHERE public.food_legends_nft_attestation_issuances.deadline <= floor(extract(epoch FROM now()))
      RETURNING nonce::text AS nonce, deadline, signature
    )
    SELECT EXISTS (SELECT 1 FROM eligible_run) AS eligible,
           (SELECT nonce FROM issued LIMIT 1) AS issued_nonce,
           (SELECT deadline FROM issued LIMIT 1) AS issued_deadline,
           (SELECT signature FROM issued LIMIT 1) AS issued_signature`,
    [
      challengeId,
      recipient,
      nonce,
      deadline,
      BOSS_ENCOUNTER_REPLAY_VERSION,
      GIANT_BARBELL_CHALLENGE,
      GIANT_BARBELL_CONFIGURATION_ID,
      signature,
    ],
  ) as Array<{ eligible: boolean; issued_nonce?: string; issued_deadline?: number; issued_signature?: `0x${string}` }>;

  if (!rows.length || rows[0].eligible !== true) return { status: 'ineligible' };
  const row = rows[0];
  if (row.issued_nonce && row.issued_deadline && row.issued_signature) {
    return { status: 'issued', nonce: row.issued_nonce, deadline: Number(row.issued_deadline), signature: row.issued_signature };
  }

  // A retry after a lost response must receive the exact signed payload already
  // committed, not a new signature or a permanent duplicate error.
  const existing = await sql.query(
    `SELECT nonce::text AS nonce, deadline, signature
     FROM public.food_legends_nft_attestation_issuances
     WHERE recipient=$1 AND challenge_id=$2::uuid AND signature IS NOT NULL`,
    [recipient, challengeId],
  ) as Array<{ nonce: string; deadline: number; signature: `0x${string}` }>;
  if (existing.length) {
    return { status: 'existing', nonce: existing[0].nonce, deadline: Number(existing[0].deadline), signature: existing[0].signature };
  }
  return { status: 'duplicate' };
}

export async function isNftClaimAttestationEligible(challengeId: string, recipient: string): Promise<boolean> {
  if (testAdapter) return testAdapter.isEligible(challengeId, recipient);
  const sql = getSql();
  const rows = await sql.query(
    `SELECT EXISTS (
      SELECT 1
      FROM public.boss_verified_runs
      WHERE challenge_id = $1::uuid
        AND wallet_address = $2
        AND boss_defeated IS TRUE
        AND no_damage IS TRUE
        AND replay_version = $3
        AND challenge = $4
        AND configuration_id = $5
    ) AS eligible`,
    [challengeId, recipient, BOSS_ENCOUNTER_REPLAY_VERSION, GIANT_BARBELL_CHALLENGE, GIANT_BARBELL_CONFIGURATION_ID],
  ) as Array<{ eligible: boolean }>;
  return rows.length > 0 && rows[0].eligible === true;
}

export async function findLatestNftEligibleVerifiedRun(recipient: string): Promise<{ challengeId: string } | null> {
  if (testAdapter) return testAdapter.findLatestEligibleRun(recipient);
  const sql = getSql();
  const rows = await sql.query(
    `SELECT challenge_id
     FROM public.boss_verified_runs
     WHERE wallet_address = $1
       AND boss_defeated IS TRUE
       AND no_damage IS TRUE
       AND replay_version = $2
       AND challenge = $3
       AND configuration_id = $4
     ORDER BY verified_at DESC, challenge_id DESC
     LIMIT 1`,
    [recipient, BOSS_ENCOUNTER_REPLAY_VERSION, GIANT_BARBELL_CHALLENGE, GIANT_BARBELL_CONFIGURATION_ID],
  ) as Array<{ challenge_id: string }>;
  return rows.length ? { challengeId: rows[0].challenge_id } : null;
}

export async function isNftClaimAttestationStoreReady(): Promise<boolean> {
  if (testAdapter) return true;
  const sql = getSql();
  await sql.query('SELECT recipient, signature FROM public.food_legends_nft_attestation_issuances LIMIT 0');
  return true;
}
