declare const process: { env: Record<string, string | undefined> };
import { neon } from '@neondatabase/serverless';
import type { SurvivalScoreSubmission } from '../src/game/survivalScoreMessage.ts';

export interface StoredSurvivalScore extends Omit<SurvivalScoreSubmission, 'signedAt'> {
    rank: number;
    submittedAt: string;
}

interface SurvivalScoreStoreAdapter {
    insert(value: SurvivalScoreSubmission): Promise<boolean>;
    leaderboard(limit: number): Promise<StoredSurvivalScore[]>;
}

let testAdapter: SurvivalScoreStoreAdapter | null = null;

export function setSurvivalScoreStoreForTests(adapter: SurvivalScoreStoreAdapter | null): void {
    testAdapter = adapter;
}

function getSql() {
    const url = process.env.FOOD_LEGENDS_DATABASE_URL;
    if (typeof url !== 'string' || !url.startsWith('postgresql://')) {
        throw new Error('FOOD_LEGENDS_DATABASE_URL is not configured');
    }
    return neon(url);
}

export async function insertSurvivalScore(value: SurvivalScoreSubmission): Promise<boolean> {
    if (testAdapter) return testAdapter.insert(value);
    const sql = getSql();
    const rows = await sql.query(
        `INSERT INTO public.survival_scores
          (run_id, wallet_address, score, duration, wave, enemies_defeated, signed_at)
         VALUES ($1::uuid, $2, $3, $4, $5, $6, to_timestamp($7))
         ON CONFLICT (run_id) DO NOTHING
         RETURNING run_id`,
        [value.runId, value.walletAddress, value.score, value.duration, value.wave, value.enemiesDefeated, value.signedAt],
    ) as Array<{ run_id: string }>;
    return rows.length > 0;
}

export async function getSurvivalLeaderboard(limit: number): Promise<StoredSurvivalScore[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
        throw new RangeError('Survival leaderboard limit must be between 1 and 50');
    }
    if (testAdapter) return testAdapter.leaderboard(limit);

    const sql = getSql();
    const rows = await sql.query(
        `WITH best_per_wallet AS (
           SELECT DISTINCT ON (wallet_address)
             run_id, wallet_address, score, duration, wave, enemies_defeated, submitted_at
           FROM public.survival_scores
           ORDER BY wallet_address, score DESC, wave DESC, duration ASC,
             enemies_defeated DESC, submitted_at ASC, run_id ASC
         ),
         ranked AS (
           SELECT row_number() OVER (
             ORDER BY score DESC, wave DESC, duration ASC,
               enemies_defeated DESC, submitted_at ASC, wallet_address ASC
           ) AS rank,
           run_id, wallet_address, score, duration, wave, enemies_defeated, submitted_at
           FROM best_per_wallet
         )
         SELECT rank, run_id, wallet_address, score, duration, wave, enemies_defeated, submitted_at
         FROM ranked ORDER BY rank LIMIT $1`,
        [limit],
    ) as Array<{
        rank: number | string;
        run_id: string;
        wallet_address: string;
        score: number | string;
        duration: number | string;
        wave: number | string;
        enemies_defeated: number | string;
        submitted_at: string;
    }>;

    return rows.map(row => ({
        rank: Number(row.rank),
        runId: row.run_id,
        walletAddress: row.wallet_address,
        score: Number(row.score),
        duration: Number(row.duration),
        wave: Number(row.wave),
        enemiesDefeated: Number(row.enemies_defeated),
        submittedAt: row.submitted_at,
    }));
}
