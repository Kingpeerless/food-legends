import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { sdkReady } from '../sdk/runSdk.ts';
import type { LeaderboardApi, LeaderboardEntry, PodiumScoresResponse, ScoreToken, SubmitScoreParams, SubmitScoreResult } from '@series-inc/rundot-game-sdk';

export type SurvivalBoardEntry = Pick<LeaderboardEntry, 'username' | 'score' | 'rank'>;

// Keep the SDK boundary narrow so local browser builds can run without the RUN host.
type BoardApi = Partial<LeaderboardApi>;

function leaderboard(): BoardApi | undefined {
    if (!sdkReady()) return undefined;
    return (RundotGameAPI as unknown as { leaderboard?: BoardApi } | undefined)?.leaderboard;
}

export async function requestSurvivalScoreToken(): Promise<Pick<ScoreToken, 'token' | 'expiresAt'>> {
    const api = leaderboard();
    if (typeof api?.createScoreToken !== 'function') throw new Error('RUN score tokens are unavailable outside the RUN host.');
    const result = await api.createScoreToken('survival');
    if (!result || typeof result.token !== 'string' || !result.token) throw new Error('RUN did not return a score token.');
    return { token: result.token, expiresAt: result.expiresAt };
}

export async function submitSurvivalScore(token: string, score: number, duration: number, wave: number, enemiesDefeated: number): Promise<SubmitScoreResult> {
    const api = leaderboard();
    if (typeof api?.submitScore !== 'function') throw new Error('RUN score submission is unavailable outside the RUN host.');
    const params: SubmitScoreParams = { token, score, duration, mode: 'survival', period: 'alltime', metadata: { wave, enemiesDefeated } };
    return api.submitScore(params);
}

export async function getSurvivalPodium(): Promise<SurvivalBoardEntry[]> {
    const api = leaderboard();
    if (typeof api?.getPodiumScores !== 'function') throw new Error('RUN leaderboard is unavailable outside the RUN host.');
    const response: PodiumScoresResponse = await api.getPodiumScores({ mode: 'survival', period: 'alltime', topCount: 5 });
    return Array.isArray(response?.entries) ? response.entries : [];
}
