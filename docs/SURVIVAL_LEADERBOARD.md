# Survival leaderboard

The standalone Vercel Survival board uses a Neon-backed score table and is separate from both the RUN-host Survival board and the server-verified Giant Barbell board.

## Submission flow

1. The game creates a unique UUID for each Survival run.
2. At run end, the client signs the exact wallet, run ID, score, duration, wave, enemy count and signing timestamp with the connected X Layer EOA using EIP-191 personal_sign.
3. POST /api/survival-submit validates the request shape, numeric bounds, signature age and recovered wallet address.
4. The database accepts each run ID once. Duplicate submissions are rejected.
5. GET /api/survival-leaderboard?limit=5 returns each wallet's best submitted score.

Ranking is score descending, then wave descending, duration ascending, and enemies defeated descending. The UI labels the entries as wallet-signed, self-reported scores.

## Integrity boundary

The signature proves that the wallet approved the submitted numbers; it does NOT prove that those numbers came from a genuine Survival session. There is no server-side deterministic Survival simulator yet, so the client can still sign fabricated but in-range scores. Do not call these entries server-verified or use them for NFT rewards. A future anti-cheat phase must replay Survival inputs through an authoritative server simulation before elevating these entries to verified status.
