# JUNK FOOD WORLD — Food Legends

JUNK FOOD WORLD is a 2D action game built with PixiJS, React, TypeScript and Vite, and integrated with the RUNdot Game SDK. Players fight through a campaign or try to survive increasingly difficult enemy waves.

## Game modes

- **Campaign:** Play the chapter-based story, choose an unlocked hero and difficulty, fight through zones and bosses, and earn in-game score, Food Coins and progression. Campaign progress and achievements are saved locally through the game's progress layer.
- **Survival:** Start an endless wave run using the existing movement and combat systems. Waves grow more difficult; the run ends when the player is defeated. Survival results include score, wave, enemies defeated and duration. When hosted by RUNdot, the game requests a score token and submits the result to the configured global all-time Survival leaderboard. The RUN host controls score acceptance; this client does not provide deterministic replay verification or claim scores are tamper-proof. Outside the RUN host, leaderboard calls may be unavailable while gameplay remains playable.

## Food Legends and achievements

The Food Legends gallery displays local campaign achievement progress and includes a separate server-verified Flawless Fighter NFT claim area. NFT eligibility is not inferred from local achievement flags: it requires a successful server-verified Giant Barbell replay on the fixed Burger/Standard/Arcade/no-upgrades configuration, with the player alive and at replay-v1 starting health of 100. The server checks the persisted verified run and issues the contract's EIP-712 `Food Legends` version `1` attestation only when eligible. This standalone challenge does not prove campaign progression. Claiming remains unavailable unless the collectible, issuer, RPC, database and server configuration pass runtime checks.

## Wallet connection

The HUD includes an optional injected EVM wallet connection control. It supports provider discovery through EIP-1193 and EIP-6963 where available, shows the connected address, and detects/switches to X Layer Mainnet (chain ID `196`, currency OKB). Connecting alone does not prove achievement eligibility. The gallery checks the connected wallet against the server-verified run, checks on-chain claim status, requests an attestation from the server, and submits `FoodLegendsCollectible.claim(attestation, signature)` through the connected provider. It reports a mint only after a successful transaction receipt, then refreshes `hasClaimed`; when available it also extracts the minted token ID from the receipt. Wallet connection remains optional and core play does not require it. This UI has not been verified by a real wallet/browser end-to-end test.

The **Boss Board** displays server-verified Giant Barbell replay results. The **Survival Leaderboard** is separate and displays wallet-signed but self-reported gameplay scores; Survival scores never qualify for Flawless Fighter or NFT rewards.

The claim service requires server-only `BOSS_CHALLENGE_SECRET` (at least 32 bytes), `FOOD_LEGENDS_DATABASE_URL`, `FOOD_LEGENDS_RPC_URL`, `FOOD_LEGENDS_COLLECTIBLE_ADDRESS`, and `FOOD_LEGENDS_ISSUER_PRIVATE_KEY`. The service requires X Layer chain ID `196` and checks that the private-key-derived signer matches the collectible's immutable `issuer()`. Never expose these values through browser/Vite variables. Database setup requires the migrations in the dependency-safe order documented in [the production database migration runbook](./docs/DATABASE_PRODUCTION_MIGRATION_RUNBOOK.md); production migration status must be checked against its authoritative ledger. This repository does not establish that a production collectible is deployed, that production variables are configured, or that the TapeOut circuit has been live-verified. The UI fails closed when runtime checks do not pass.

## Requirements and local development

- Node.js 18 or newer and npm.

Install the locked dependencies and start Vite:

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite (typically `http://localhost:5173`). The application initializes the RUNdot SDK when hosted; local browser play can continue without RUN host services, but leaderboard features may be unavailable.

Build the production bundle and serve it locally for a preview:

```sh
npm run build
npm run preview
```

`npm run deploy` builds and invokes the RUNdot deployment CLI. Deployment is intentionally not performed by these instructions; configure the RUN platform project and review its deployment requirements before using it.

## Project layout

```text
src/main.tsx                 App boot, progress loading and RUN lifecycle hooks
src/game/cityScene.ts        Pixi game scene, campaign and Survival gameplay
src/game/campaign.ts         Chapter and campaign content
src/game/arsenal.ts          Heroes, weapons and upgrades
src/game/survivalLeaderboard.ts  RUNdot Survival score-token and leaderboard calls
src/state/store.ts           Runtime game state
src/state/progress.ts        Game progress persistence
src/state/achievements.ts    In-game achievement definitions and recording
src/ui/Hud.tsx               Game HUD, mode controls and results
src/ui/WalletConnect.tsx     Optional injected-wallet connection UI
src/ui/CollectiblesGallery.tsx In-game Food Legends achievement gallery
rundot/leaderboard.config.json  Survival leaderboard configuration
```

The Survival leaderboard is configured for the `survival` mode and the all-time period. RUN platform-side setup and host availability are required to verify live score-token and leaderboard behavior. Scores are not evidence for on-chain rewards.

## SDK and platform documentation

- [RUNdot developer documentation](https://series-1.gitbook.io/rundot-docs)
- Installed SDK version: `@series-inc/rundot-game-sdk` `5.34.0` (see `package.json`).
