import { recoverMessageAddress } from 'viem';
import { simulateGiantBarbellEncounter } from '../src/game/simulation/bossEncounter.ts';
import {
  getBossChallengeSecret,
  getWalletChallengeMessage,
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
      return Response.json({ error: 'in¶»§q«^