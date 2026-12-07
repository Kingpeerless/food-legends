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

The wallet control emits a `food-legends:boss-challenge-ready` browser event with the signed challenge details for the gameplay layer. The replay submission path still needs to consume that event and attach the signature.

Client-supplied boss health, player health, loadout, difficulty, and outcome fields are not accepted as replay data.

A successful response includes `verified: true` only when the simulator derives a boss defeat and the player remains alive.

## Security boundaries still open

- The EIP-191 proof supports externally owned accounts (EOAs). EIP-1271 contract-wallet signature validation is not implemented.
- The wallet signature proves control of the address bound into this standalone challenge, but does not prove campaign progression or a unique human identity.
- The event is emitted by the wallet control, but the actual in-game replay capture/submission flow still needs to consume it and send `walletSignature` with the replay.
- No per-IP rate limiter or abuse quota is wired into these endpoints.
- The simulator verifies only the standalone flat-arena challenge. It does not prove campaign progression or reproduce every production scene detail.
- A verification response is not yet an NFT claim credential. Do not mint an NFT or grant a permanent achievement from it until the contract's exact issuer-signature domain, wallet/nonce rules, and claim function have been checked against the deployed verifier.

The challenge ledger makes each successful challenge single-use. Contract claim authorization remains a separate step and must use the existing verifier contract's canonical EIP-712 domain and replay protection.


## In-game challenge flow

1. Connect an EOA wallet on X Layer and request a signed Giant Barbell challenge.
2. Choose START GIANT BARBELL CHALLENGE. The game starts a dedicated one-room arena and locks the run to Burger, Standard, no upgrades and Arcade difficulty.
3. The game records one move/jump/fire input frame per fixed 60 Hz simulation tick. Mouse aiming and special blasts are disabled in this mode because they are not part of the server replay format.
4. When the Giant Barbell is defeated, the game submits the recorded frames, signed challenge token and EIP-191 wallet signature to POST /api/boss-challenge-verify.
5. The wallet control displays the server verdict. A failed run can be retried while the challenge remains valid; a verified win consumes the challenge.

The dedicated run is deliberately separate from campaign progression. It does not grant campaign achievements or claim an NFT. The server result is the verification authority; local victory UI alone is not proof.
