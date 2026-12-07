import { recoverMessageAddress } from 'viem';
import { simulateGiantBarbellEncounter } from '../src/game/simulation/bossEncounter.ts';
import {
  getBossChallengeSecret,
  getWalletChallengeMessage,
  deriveBossAchievementFields,
  normalizeWalletAddress,
  verifyGiantBarbellChallengeToken,
} from '../server/bossChallenge.ts';
import { claimChallenge, finishChallenge } from '../server/bossChallengeStore.ts';

const headers = { 'Cache-Control': 'no-store, max-age=0', 'X-Content-Type-Options': 'nosniff' };

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST') {
      return Response.json({ error: 'method_not_allowed' }, { status: 405, headers: { ...headers, Allow: 'POST' } });
    }
    const secret = getBossChallengeSecret();
    if (!secret) return Response.json({ error: 'challenge_service_unavailable' }, { status: 503, headers });

    let body: unknown;
    try { body = await request.json(); }
    catch { return Response.json({ error: 'invalid_json' }, { status: 400, headers }); }
    if (!body || typeof body !== 'object' || Array.isArray(body)
      || !exactKeys(body as Record<string, unknown>, ['challengeToken', 'walletSignature', 'replay'])) {
      return Response.json({ error: 'invalid_request_shape' }, { status: 400, headers });
    }

    const input = body as Record<string, unknown>;
    if (typeof input.challengeToken !== 'string' || input.challengeToken.length > 4096
      || typeof input.walletSignature !== 'string' || !/^0x[0-9a-fA-F]{130}$/.test(input.walletSignature)) {
      return Response.json({ error: 'invalid_wallet_proof' }, { status: 401, headers });
    }

    const claims = await verifyGiantBarbellChallengeToken(input.challengeToken, secret);
    if (!claims) return Response.json({ error: 'invalid_or_expired_challenge' }, { status: 401, headers });

    let recoveredAddress: string;
    try {
      recoveredAddress = await recoverMessageAddress({
        message: getWalletChallengeMessage(input.challengeToken),
        signature: input.walletSignature as `0x${string}`,
      });
    } catch {
      return Response.json({ error: 'invalid_wallet_proof' }, { status: 401, headers });
    }
    const walletAddress = normalizeWalletAddress(recoveredAddress);
    if (!walletAddress || walletAddress !== claims.walletAddress) {
      return Response.json({ error: 'wallet_signature_mismatch' }, { status: 403, headers });
    }

    let claim;
    try { claim = await claimChallenge(claims.challengeId, input.challengeToken, walletAddress); }
    catch { return Response.json({ error: 'challenge_service_unavailable' }, { status: 503, headers }); }
    if (!claim.claimed) {
      const status = claim.reason === 'not_found' || claim.reason === 'expired' ? 401 : 409;
      return Response.json({ error: claim.reason === 'consumed' ? 'challenge_already_used' : 'challenge_not_available' }, { status, headers });
    }

    const result = simulateGiantBarbellEncounter(input.replay);
    const verified = result.status === 'won' && result.playerHealth > 0;
    if (!verified) {
      try { await finishChallenge(claims.challengeId, false); }
      catch { return Response.json({ error: 'challenge_service_unavailable' }, { status: 503, headers }); }
      if (result.status === 'invalid') {
        return Response.json({ error: 'invalid_replay', reason: result.reason, challengeId: claims.challengeId }, { status: 400, headers });
      }
      return Response.json({ verified: false, challengeId: claims.challengeId, status: result.status }, { status: 200, headers });
    }

    try {
      const achievements = deriveBossAchievementFields(result, claims.replayVersion);
      const consumed = await finishChallenge(claims.challengeId, true, {
        ticks: result.ticks,
        playerHealth: result.playerHealth,
        phase: result.phase,
        replayVersion: claims.replayVersion,
        ...achievements,
      });
      if (!consumed) return Response.json({ error: 'challenge_not_available' }, { status: 409, headers });
    } catch {
      return Response.json({ error: 'challenge_service_unavailable' }, { status: 503, headers });
    }

    const achievements = deriveBossAchievementFields(result, claims.replayVersion);
    return Response.json({
      verified: true,
      challengeId: claims.challengeId,
      walletAddress,
      replayVersion: claims.replayVersion,
      ...achievements,
      flawlessFighterEligible: achievements.bossDefeated && achievements.noDamage,
      result,
    }, { status: 200, headers });
  },
};
