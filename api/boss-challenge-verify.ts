import { simulateGiantBarbellEncounter } from '../src/game/simulation/bossEncounter.ts';
import {
  getBossChallengeSecret,
  verifyGiantBarbellChallengeToken,
} from '../server/bossChallenge.ts';

const headers = {
  'Cache-Control': 'no-store, max-age=0',
  'X-Content-Type-Options': 'nosniff',
};

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST') {
      return Response.json(
        { error: 'method_not_allowed' },
        { status: 405, headers: { ...headers, Allow: 'POST' } },
      );
    }

    const secret = getBossChallengeSecret();
    if (!secret) {
      return Response.json(
        { error: 'challenge_service_unavailable' },
        { status: 503, headers },
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: 'invalid_json' }, { status: 400, headers });
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)
      || !exactKeys(body as Record<string, unknown>, ['challengeToken', 'replay'])) {
      return Response.json({ error: 'invalid_request_shape' }, { status: 400, headers });
    }

    const input = body as Record<string, unknown>;
    const claims = await verifyGiantBarbellChallengeToken(input.challengeToken, secret);
    if (!claims) {
      return Response.json({ error: 'invalid_or_expired_challenge' }, { status: 401, headers });
    }

    const result = simulateGiantBarbellEncounter(input.replay);
    if (result.status === 'invalid') {
      return Response.json(
        { error: 'invalid_replay', reason: result.reason, challengeId: claims.challengeId },
        { status: 400, headers },
      );
    }

    return Response.json({
      challengeId: claims.challengeId,
      verified: result.status === 'won',
      result,
    }, { status: 200, headers });
  },
};
