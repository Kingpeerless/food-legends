import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { sdkReady } from '../sdk/runSdk.ts';
import { getActiveWalletSession } from './walletSession.ts';
import { getSurvivalScoreMessage } from './survivalScoreMessage.ts';
import type { LeaderboardApi, LeaderboardEntry, PodiumScoresResponse, ScoreToken, SubmitScoreParams, SubmitScoreResult } from '@series-inc/rundot-game-sdk';

export interface SurvivalBoardEntry {
    rank: number;
    walletAddress?: string;
    username?: string;
    score: number;
    duration?: number;
    wave?: number;
    enemiesDefeated?: number;
    submittedAt?: string;
}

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
    if (typeof api?.getPodiumScores === 'function') {
        try {
            const response: PodiumScoresResponse = await api.getPodiumScores({ mode: 'survival', period: 'alltime', topCount: 5 });
            if (Array.isArray(response?.entries)) {
                return response.entries.map((entry: LeaderboardEntry, index) => ({
                    rank: entry.rank ?? index + 1,
                    username: entry.username || 'Player',
                    score: entry.score,
                }));
            }
        } catch {
            // Fall through to the standalone leaderboard if the host board is unavailable.
        }
    }

    const response = await fetch('/api/survival-leaderboard?limit=5', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
    });
    const payload = await response.json() as { entries?: SurvivalBoardEntry[]; error?: string };
    if (!response.ok || !Array.isArray(payload.entries)) {
        throw new Error(payload.error || 'Survival leaderboard is unavailable.');
    }
    return payload.entries;
}

function hexUtf8(value: string): string {
    return `0x${Array.from(new TextEncoder().encode(value), byte => byte.toString(16).padStart(2, '0')).join('')}`;
}

export async function submitWalletLinkedSurvivalScore(
    runId: string,
    score: number,
    duration: number,
    wave: number,
    enemiesDefeated: number,
): Promise<{ accepted: true; message: string }> {
    const session = getActiveWalletSession();
    if (!session?.provider || !session.address) {
        throw new Error('Connect your X Layer wallet before submitting a Survival score.');
    }
    if (session.chainId !== '0xc4') {
        throw new Error('Switch your connected wallet to X Layer before submitting a Survival score.');
    }

    const [accounts, chain] = await Promise.all([
        session.provider.request({ method: 'eth_accounts' }),
        session.provider.request({ method: 'eth_chainId' }),
    ]);
    const activeAddress = Array.isArray(accounts) && typeof accounts[0] === 'string' ? accounts[0].toLowerCase() : '';
    if (activeAddress !== session.address.toLowerCase() || typeof chain !== 'string' || BigInt(chain) !== 196n) {
        throw new Error('Wallet account or network changed. Reconnect on X Layer and try again.');
    }

    const submission = {
        runId,
        walletAddress: session.address.toLowerCase(),
        score,
        duration,
        wave,
        enemiesDefeated,
        signedAt: Math.floor(Date.now() / 1000),
    };
    const message = getSurvivalScoreMessage(submission);
    const signature = await session.provider.request({
        method: 'personal_sign',
        params: [hexUtf8(message), session.address],
    });
    if (typeof signature !== 'string' || !/^0x[0-9a-fA-F]{130}$/.test(signature)) {
        throw new Error('Wallet returned an invalid Survival score signature.');
    }

    const [accountsAfter, chainAfter] = await Promise.all([
        session.provider.request({ method: 'eth_accounts' }),
        session.provider.request({ method: 'eth_chainId' }),
    ]);
    const addressAfter = Array.isArray(accountsAfter) && typeof accountsAfter[0] === 'string' ? accountsAfter[0].toLowerCase() : '';
    if (addressAfter !== submission.walletAddress || typeof chainAfter !== 'string' || BigInt(chainAfter) !== 196n) {
        throw new Error('Wallet account or network changed while signing. Start a new Survival run.');
    }

    const response = await fetch('/api/survival-submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ ...submission, signature }),
    });
    const payload = await response.json() as { accepted?: boolean; message?: string; error?: string };
    if (!response.ok || payload.accepted !== true) {
        throw new Error(payload.error || 'Survival score submission failed.');
    }
    return { accepted: true, message: payload.message || 'Wallet-signed Survival score submitted.' };
}
