import { recoverMessageAddress } from 'viem';
import { normalizeWalletAddress } from '../server/bossChallenge.ts';
import { insertSurvivalScore } from '../server/survivalScoreStore.ts';
import { getSurvivalScoreMessage, type SurvivalScoreSubmission } from '../src/game/survivalScoreMessage.ts';

const headers = { 'Cache-Control': 'no-store, max-age=0', 'X-Content-Type-Options': 'nosniff' };
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SIGNATURE_PATTERN = /^0x[0-9a-fA-F]{130}$/;
const MAX_SCORE = 1_000_000_000;
const MAX_DURATION = 10 * 60 * 60;
const MAX_WAVE = 250;
const MAX_ENEMIES = 6000;
const MAX_SIGNATURE_AGE_SECONDS = 5 * 60;

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
    const actual = Object.keys(value).sort();
    const expected = [...keys].sort();
    return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}

function validInteger(value: unknown, min: number, max: number): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

export default {
    async fetch(request: Request): Promise<Response> {
        if (request.method !== 'POST') {
            return Response.json({ error: 'method_not_allowed' }, { status: 405, headers: { ...headers, Allow: 'POST' } });
        }

        let body: unknown;
        try { body = await request.json(); }
        catch { return Response.json({ error: 'invalid_json' }, { status: 400, headers }); }

        const keys = ['runId', 'walletAddress', 'score', 'duration', 'wave', 'enemiesDefeated', 'signedAt', 'signature'];
        if (!body || typeof body !== 'object' || Array.isArray(body)
            || !exactKeys(body as Record<string, unknown>, keys)) {
            return Response.json({ error: 'invalid_request_shape' }, { status: 400, headers });
        }

        const input = body as Record<string, unknown>;
        const walletAddress = normalizeWalletAddress(input.walletAddress);
        if (!walletAddress || typeof input.runId !== 'string' || !UUID_PATTERN.test(input.runId)
            || !validInteger(input.score, 0, MAX_SCORE)
            || !validInteger(input.duration, 1, MAX_DURATION)
            || !validInteger(input.wave, 1, MAX_WAVE)
            || !validInteger(input.enemiesDefeated, 0, MAX_ENEMIES)
            || !validInteger(input.signedAt, 1, Math.floor(Date.now() / 1000) + 30)
            || typeof input.signature !== 'string' || !SIGNATURE_PATTERN.test(input.signature)) {
            return Response.json({ error: 'invalid_survival_score' }, { status: 400, headers });
        }

        const now = Math.floor(Date.now() / 1000);
        if (now - input.signedAt > MAX_SIGNATURE_AGE_SECONDS || input.signedAt - now > 30) {
            return Response.json({ error: 'signature_expired' }, { status: 401, headers });
        }

        const submission: SurvivalScoreSubmission = {
            runId: input.runId,
            walletAddress,
            score: input.score,
            duration: input.duration,
            wave: input.wave,
            enemiesDefeated: input.enemiesDefeated,
            signedAt: input.signedAt,
        };

        try {
            const recovered = normalizeWalletAddress(await recoverMessageAddress({
                message: getSurvivalScoreMessage(submission),
                signature: input.signature as `0x${string}`,
            }));
            if (!recovered || recovered !== walletAddress) {
                return Response.json({ error: 'wallet_signature_mismatch' }, { status: 403, headers });
            }

            const inserted = await insertSurvivalScore(submission);
            if (!inserted) return Response.json({ error: 'run_already_submitted' }, { status: 409, headers });
            return Response.json({ accepted: true, verified: false, message: 'Wallet-signed score submitted. Gameplay stats are self-reported.' }, { status: 201, headers });
        } catch {
            return Response.json({ error: 'survival_submission_unavailable' }, { status: 503, headers });
        }
    },
};
