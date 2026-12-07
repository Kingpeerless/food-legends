# Giant Barbell challenge API (v1)

These endpoints are for the standalone, fixed-configuration Giant Barbell challenge. They do not verify that a player completed the campaign or reached the boss through the production campaign route.

## Issue a challenge

`POST /api/boss-challenge`

No request body is required. The server returns a signed challenge with a 15-minute expiry and the canonical setup:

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
  "replay": {
    "version": 1,
    "challenge": "giant-barbell-arcade-v1",
    "frames": [
      { "move": 1, "jump": false, "fire": true }
    ]
  }
}
```

The server verifies the HMAC token and expiry, atomically claims the matching unconsumed database record, then runs the deterministic simulator using server-defined rules. The token hash must match the stored record. A concurrent request cannot claim a challenge already being processed. A successful win consumes the record; later submissions receive `409 challenge_already_used`. Failed/non-winning attempts release the record for retry, with a maximum of five attempts per challenge. Processing claims have a 45-second lease so abandoned requests can be retried.

Client-supplied boss health, player health, loadout, difficulty, and outcome fields are not accepted as replay data.

A successful response includes `verified: true` only when the simulator derives a boss defeat and the player remains alive.

## Security boundaries still open

- Tokens are stateless and can be reused until expiry. There is no persistent challenge-consumption store in this project yet.
- Challenges are not bound to a wallet or authenticated player. Possession of a valid token is enough to submit a replay.
- No rate limiter or abuse quota is wired into these endpoints.
- The simulator verifies only the standalone flat-arena challenge. It does not prove campaign progression or reproduce every production scene detail.
- A verification response is not yet a claim credential. Do not issue an NFT or achievement from it until wallet ownership, one-time claim consumption, and issuer authorization are implemented.

For single-use claims, add a persistent challenge/claim ledger or use the contract's replay-protected nonce after the verified run has been bound to the claimant's authenticated wallet.
