import { getNftClaimServiceStatus } from '../server/nftClaimAttestation.ts';
import { recoverMessageAddress } from 'viem';
import { normalizeWalletAddress } from '../server/bossChallenge.ts';
import { findLatestNftEligibleVerifiedRun } from '../server/nftClaimAttestationStore.ts';
import { CLAIM_ELIGIBILITY_PROOF_MAX_AGE_SECONDS, getClaimEligibilityProofMessage } from '../src/game/claimEligibilityProof.ts';

const headers = { 'Cache-Control': 'no-store, max-age=0', 'X-Content-Type-Options': 'nosniff' };

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method === 'POST') {
      let body: unknown;
      try { body = await request.json(); }
      catch { return Response.json({ error: 'invalid_json' }, { status: 400, headers }); }
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return Response.json({ error: 'invalid_request_shape' }, { status: 400, headers });
      }
      const input = body as Record<string, unknown>;
      if (Object.keys(input).sort().join(',') !== 'issuedAt,signature,walletAddress'
        || typeof input.walletAddress !== 'string'
        || typeof input.signature !== 'string' || !/^0x[0-9a-fA-F]{130}$/.test(input.signature)
        || typeof input.issuedAt !== 'number' || !Number.isSafeInteger(input.issuedAt)) {
        return Response.json({ error: 'invalid_request_shape' }, { status: 400, headers });
      }
      const walletAddress = normalizeWalletAddress(input.walletAddress);
      const now = Math.floor(Date.now() / 1000);
      if (!walletAddress || input.issuedAt > now + 30 || now - input.issuedAt > CLAIM_ELIGIBILITY_PROOF_MAX_AGE_SECONDS) {
        return Response.json({ error: 'invalid_wallet_proof' }, { status: 401, headers });
      }
      try {
        const recovered = await recoverMessageAddress({
          message: getClaimEligibilityProofMessage(walletAddress, input.issuedAt),
          signature: input.signature as `0x${string}`,
        });
        if (normalizeWalletAddress(recovered) !== walletAddress) {
          return Response.json({ error: 'wallet_signature_mismatch' }, { status: 403, headers });
        }
        const run = await findLatestNftEligibleVerifiedRun(walletAddress);
        return Response.json(run
          ? { eligible: true, challengeId: run.challengeId }
          : { eligible: false }, { headers });
      } catch {
        return Response.json({ error: 'eligibility_service_unavailable' }, { status: 503, headers });
      }
    }
    if (request.method !== 'GET') {
      return Response.json({ error: 'method_not_allowed' }, { status: 405, headers: { ...headers, Allow: 'GET' } });
    }
    try {
      return Response.json(await getNftClaimServiceStatus(), { headers });
    } catch {
      // Deliberately hide RPC, signer and configuration errors from the client.
      return Response.json({ available: false }, { headers });
    }
  },
};
