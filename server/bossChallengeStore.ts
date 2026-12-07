declare const process: { env: Record<string, string | undefined> };
import { neon } from '@neondatabase/serverless';
export type ChallengeClaimResult = { claimed: true; attempts: number } | { claimed: false; reason: 'not_found' | 'expired' | 'consumed' | 'busy' | 'attempt_limit' | 'locked' };
export interface VerifiedBossRunResult {
  ticks: number;
  playerHealth: number;
  phase: number;
  replayVersion: number;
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
async function hashToken(token: s¶»§q«^