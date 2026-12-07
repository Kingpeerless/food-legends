# Giant Barbell challenge API (v1)

These endpoints are for the standalone, fixed-configuration Giant Barbell challenge. They do not verify that a player completed the campaign or reached the boss through the production campaign route.

## Issue a challenge

`POST /api/boss-challenge`

Request JSON:

\`\`\`json
{ "walletAddress": "0x..." }
\`\`\`

The server normalizes the EVM address, binds it into the HMAC-signed token, and writes the address alongside the token hash to the persistent challenge ledger. The returned challenge expires after 15 minutes and contains the canonical setup:

- Burger hero
- Standard weapon
- Arcade difficulty
- No upgrades
- Flat v1 arena
- Replay format version 1

The signature uses the server-only `BOSS_CHALLENGE_SECRET` environment variable. It must contain at least 32 bytes. The variable is configured for the feature-branch Preview environment only; do not expose it to browser code or configure a public `VITE_` variable.

Issuance also writes the challenge ID and SHA-256 hash of its token to the dedicated Neon PostgreSQL challenge ledger. The raw token is not stored. The Preview-only `FOOD_LEGENDS_DATABASE_URL` uses a restricted role scoped to the `foodlegends` database and `public` schema. Production has neither variable configured.

## Verify a replay

`POST /api/boss-challenge-verify`

Request JSON:

```json
{
  "challengeToken": "<token returned by the issue endpoint>",
  "walletSignature": "0x<65-byte EIP-191 personal_sign signature>",
  "replay": {
    "version": 1,
    "challenge": "giant-barbell-arcade-v1",
    "frames": [
      { "move": 1, "jump": false, "fire": true }
    ]
  }
}
```

The server verifies the HMAC token and expiry, recovers the signer of the EIP-191 message defined below, checks that it matches the wallet address bound into the token and ledger, and then atomically claims the unconsumed record. It runs the deterministic simulator only after those checks pass. A concurrent request cannot claim a challenge already being processed. A successful win consumes the record; later submissions receive `409 challenge_already_used`. Failed/non-winning attempts release the record for retry, with a maximum of five attempts per challenge. Processing claims have a 45-second lease so abandoned requests can be retried.

The exact message signed with `personal_sign` is:

\`\`\`text
FOOD LEGENDS - GIANT BARBELL CHALLENGE

Sign this message to prove ownership of the wallet for this challenge.
This is an off-chain signature and does not authorize a transaction.

Challenge token:
<the exact token returned by the issue endpoint>
\`\`\`

The wallet control emits the signed challenge details to the gameplay layer. The dedicated Giant Barbell mode consumes that proof, records the input replay, and submits the replay together with the token and EIP-191 signature.

Client-supplied boss health, player health, loadout, difficulty, and outcome fields are not accepted as replay data.

A successful response includes `verified: true` only when the simulator derives a boss defeat and the player remains alive.

## Security boundaries still open

- The EIP-191 proof supports externally owned accounts (EOAs). EIP-1271 contract-wallet signature validation is not implemented.
- The wallet signature proves control of the address bound into this standalone challenge, but does not prove campaign progression or a unique human identity.
- The in-game challenge replay is wired to the server verifier, but a real wallet-signed browser playtest is still required before this flow can be considered end-to-end validated.
- No per-IP rate limiter or abuse quota is wired into these endpoints.
- The simulator verifies only the standalone flat-arena challenge. It does not prove campaign progression or reproduce every production scene detail.
- A verification response is not yet an NFT claim credential. Do not mint an NFT or grant a permanent achievement from it until the contract's exact issuer-signature domain, wallet/nonce rules, and claim function have been checked against the deployed verifier.

The challenge ledger makes each successful challenge single-use. On success, the verifier atomically consumes the challenge and stores the server-derived run result in `public.boss_verified_runs`. This history is separate from the expiring challenge ledger and survives challenge cleanup.

## Verified Giant Barbell leaderboard

`GET /api/boss-leaderboard?limit=10` returns up to 50 verified entries (default 10). The endpoint is read-only and does not accept submitted scores.

Example response:

```json
{
  "challenge": "giant-barbell-arcade-v1",
  "entries": [
    {
      "rank": 1,
      "walletAddress": "0x...",
      "ticks": 1200,
      "playerHealth": 75,
      "phase": 2,
      "replayVersion": 1,
      "verifiedAt": "2026-12-07T18:00:00.000Z"
    }
  ]
}
```

Each wallet appears once, using its best verified run. Ranking is fastest clear time first (60 simulation ticks per second), then highest remaining player health, then earliest verification time. The game HUD exposes this board separately from the existing RUN-host survival leaderboard.

Only results produced by the server simulator are written. A failed, incomplete, invalid, expired, or replayed challenge does not create another board entry. The leaderboard covers the standalone Giant Barbell challenge only; it does not prove campaign completion and is not an NFT claim credential.

Contract claim authorization remains a separate step and must use the existing verifier contract's canonical EIP-712 domain and replay protection.


## In-game challenge flow

1. Connect an EOA wallet on X Layer and request a signed Giant Barbell challenge.
2. Choose START GIANT BARBELL CHALLENGE. The game starts a dedicated one-room arena and locks the run to Burger, Standard, no upgrades and Arcade difficulty.
3. The game records one move/jump/fire input frame per fixed 60 Hz simulation tick. Mouse aiming and special blasts are disabled in this mode because they are not part of the server replay format.
4. When the Giant Barbell is defeated, the game submits the recorded frames, signed challenge token and EIP-191 wallet signature to POST /api/boss-challenge-verify.
5. The wallet control displays the server verdict. A failed run can be retried while the challenge remains valid; a verified win consumes the challenge.

The dedicated run is deliberately separate from campaign progression. It does not grant campaign achievements or claim an NFT. The server result is the verification authority; local victory UI alone is not proof. The HUD's Boss Board reads only server-verified wins and is not connected to the RUN survival score API.
