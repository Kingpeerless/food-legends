import { issueGiantBarbellChallenge, getBossChallengeSecret, normalizeWalletAddress } from '../server/bossChallenge.ts';
import { persistIssuedChallenge } from '../server/bossChallengeStore.ts';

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
      || !exactKeys(body as Record<string, unknown>, ['walletAddress'])) {
      return Response.json({ error: 'invalid_request_shape' }, { status: 400, headers });
    }
    const walletAddress = normalizeWalletAddress((body as Record<string, unknown>).walletAddress);
    if (!walletAddress) return Response.json({ error: 'invalid_wallet_address' }, { status: 400, headers });

    try {
      const challenge = await issueGiantBarbellChallenge(secret, walletAddress);
      await persistIssuedChallenge(challenge.challengeId, challenge.token, walletAddress, challenge.issuedAt, challenge.expiresAt);
      return Response.json(challenge, { status: 201, headers });
    } catch {
      return Response.json({ error: 'challenge_service_unavailable' }, { status: 503, headers });
    }
  },
};
