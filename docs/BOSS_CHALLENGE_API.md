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

The signature uses the server-only `BOSS_CHALLENGE_SECRET` environment variable. It must contain at least 32 bytes. Configure it only in the server runtime; do not expose it to browser code or configure a public `VITE_` variable. Repository code alone does not prove whether any Preview or production environment currently has it configured.

Issuance also writes the challenge ID and SHA-256 hash of its token to the PostgreSQL challenge ledger. The raw token is not stored. `FOOD_LEGENDS_DATABASE_URL` is required by the challenge, verified-run, attestation issuance, and Survival stores. Use a restricted application role; its permissions are documented in the [database production migration runbook](./DATABASE_PRODUCTION_MIGRATION_RUNBOOK.md). Whether a deployment has the variable configured is not established by the repository.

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

A successful response includes `verified: true` only when the simulator derives a boss defeat (`bossHealth <= 0`) and the player remains alive (`playerHealth > 0`). The server persists `boss_defeated`, `no_damage`, `replay_version`, challenge identity and configuration identity from the fixed configuration and simulation result. For supported replay version 1, `no_damage` is derived by comparing authoritative resulting player health to the fixed starting health of 100; client-supplied achievement flags are rejected and are never used. `flawlessFighterEligible` is true only when both server-derived `bossDefeated` and `noDamage` are true.

## Security boundaries still open

- The EIP-191 proof supports externally owned accounts (EOAs). EIP-1271 contract-wallet signature validation is not implemented.
- The wallet signature proves control of the address bound into this standalone challenge, but does not prove campaign progression or a unique human identity.
- The in-game challenge replay is wired to the server verifier, but a real wallet-signed browser playtest is still required before this flow can be considered end-to-end validated.
- No per-IP rate limiter or abuse quota is wired into these endpoints.
- The simulator verifies only the standalone flat-arena challenge. It does not prove campaign progression or reproduce every production scene detail.
- The challenge is a standalone fixed simulator, not proof of campaign completion, unique human identity, or every production-scene condition. Replay and simulator correctness are bounded by replay version 1 and its configured model.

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

Only results produced by the server simulator are written. A failed, incomplete, invalid, expired, or replayed challenge does not create another board entry. The leaderboard covers the standalone Giant Barbell challenge only; it does not prove campaign completion. Its results are distinct from wallet-signed, self-reported Survival scores, and Survival scores cannot qualify for an NFT achievement.


## In-game challenge flow

1. Connect an EOA wallet on X Layer and request a signed Giant Barbell challenge.
2. Choose START GIANT BARBELL CHALLENGE. The game starts a dedicated one-room arena and locks the run to Burger, Standard, no upgrades and Arcade difficulty.
3. The game records one move/jump/fire input frame per fixed 60 Hz simulation tick. Mouse aiming and special blasts are disabled in this mode because they are not part of the server replay format.
4. When the Giant Barbell is defeated, the game submits the recorded frames, signed challenge token and EIP-191 wallet signature to POST /api/boss-challenge-verify.
5. The wallet control displays the server verdict. A failed run can be retried while the challenge remains valid; a verified win consumes the challenge.

The dedicated run is deliberately separate from campaign progression. The server result, not local victory UI or local achievement flags, is the verification authority. When a successful verification event is received in the current game session, the Food Legends gallery can show the verified wallet/run and Flawless Fighter eligibility. The gallery does not discover historical eligibility after a fresh page load unless that run is made available to the client again; the attestation endpoint independently checks persisted eligibility at claim time. The HUD's Boss Board reads only server-verified wins and is not connected to the RUN Survival score API.

## Flawless Fighter NFT claim

`POST /api/food-legends-claim-attestation` accepts exactly `{ "walletAddress": "0x...", "challengeId": "..." }`. It does not accept achievement flags. The service checks the persisted verified run for the same wallet, explicit `boss_defeated = true` and `no_damage = true`, supported replay version, and the exact approved challenge/configuration. It also checks that the wallet has not already claimed on-chain and that the configured issuer signer matches the collectible's immutable `issuer()`.

The service signs the Solidity attestation schema using EIP-712 domain name `Food Legends`, version `1`, chain ID `196`, and the configured verifying contract. Attestation fields and order are `recipient`, `bossDefeated`, `noDamage`, `nonce`, `deadline`. The short-lived signed payload is stored for duplicate/concurrent issuance protection and response recovery. This signature authorizes only the matching contract claim; it is not a wallet signature, and the issuer key must remain server-side.

The gallery uses the optional connected EIP-1193 wallet and enables claiming only for the matching eligible wallet on X Layer (196), with service/deployment status passing. It requests the attestation using only wallet address and challenge ID, ABI-encodes `claim(attestation, signature)`, and submits through the wallet provider. It displays pending/failure states and does not show a mint as complete until a successful transaction receipt; it then refreshes on-chain claimed status and extracts the token ID when the mint event is present. The UI handles user rejection, wrong network, already-claimed/ineligible response, unavailable service and transaction errors.

### Required server configuration and database setup

Server-only variables used by the current implementation:

- `BOSS_CHALLENGE_SECRET` — at least 32 bytes, for challenge-token HMAC.
- `FOOD_LEGENDS_DATABASE_URL` — PostgreSQL connection for challenge, verified-run, attestation-issuance and Survival stores.
- `FOOD_LEGENDS_RPC_URL` — X Layer RPC used to check chain ID, issuer and claim state.
- `FOOD_LEGENDS_COLLECTIBLE_ADDRESS` — collectible address; do not set it to an unverified or guessed address.
- `FOOD_LEGENDS_ISSUER_PRIVATE_KEY` — server-only attestation signer key; it must derive the immutable contract issuer.

The service fails closed unless chain ID is 196, the contract issuer matches the configured signer, and the attestation store is ready. The claim status endpoint exposes availability/address only after these runtime checks; it does not verify that the address is an approved production deployment or that its TapeOut circuit is live. No production deployment, environment configuration, real wallet/browser E2E test, or live TapeOut circuit verification is asserted here.

Apply database migrations only through the approved migration process and after checking the authoritative database migration ledger. The repository has no migration runner/ledger. The dependency-safe order, including the historical-row preflight blocker in `20261207_boss_challenge_wallet_binding.sql` and `fl_challenge_api` grants prerequisites, is in [the database production migration runbook](./DATABASE_PRODUCTION_MIGRATION_RUNBOOK.md). Do not infer production migration state from repository files.
