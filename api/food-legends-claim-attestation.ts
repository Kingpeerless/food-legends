import { createNftClaimAttestation } from '../server/nftClaimAttestation.ts';

const headers = { 'Cache-Control': 'no-store, max-age=0', 'X-Content-Type-Options': 'nosniff' };

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST') {
      return Response.json({ error: 'method_not_allowed' }, { status: 405, headers: { ...headers, Allow: 'POST' } });
    }
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: 'invalid_json' }, { status: 400, headers });
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return Response.json({ error: 'invalid_request_shape' }, { status: 400, headers });
    }
    const fields = body as Record<string, unknown>;
    if (Object.keys(fields).sort().join(',') !== 'challengeId,walletAddress'
      || typeof fields.challengeId !== 'string'
      || typeof fields.walletAddress !== 'string') {
      return Response.json({ error: 'invalid_request_shape' }, { status: 400, headers });
    }
    try {
      const result = await createNftClaimAttestation(body);
      if (!result) return Response.json({ error: 'not_eligible_or_already_issued' }, { status: 409, headers });
      return Response.json(result, { status: 200, headers });
    } catch {
      // Do not log configuration, RPC, signer or storage errors: they may include secrets.
      return Response.json({ error: 'attestation_service_unavailable' }, { status: 503, headers });
    }
  },
};
