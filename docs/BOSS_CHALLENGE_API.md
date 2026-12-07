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
  "¶»§q«^