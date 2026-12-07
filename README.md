# JUNK FOOD WORLD — Food Legends

JUNK FOOD WORLD is a 2D action game built with PixiJS, React, TypeScript and Vite, and integrated with the RUNdot Game SDK. Players fight through a campaign or try to survive increasingly difficult enemy waves.

## Game modes

- **Campaign:** Play the chapter-based story, choose an unlocked hero and difficulty, fight through zones and bosses, and earn in-game score, Food Coins and progression. Campaign progress and achievements are saved locally through the game's progress layer.
- **Survival:** Start an endless wave run using the existing movement and combat systems. Waves grow more difficult; the run ends when the player is defeated. Survival results include score, wave, enemies defeated and duration. When hosted by RUNdot, the game requests a score token and submits the result to the configured global all-time Survival leaderboard. The RUN host controls score acceptance; this client does not provide deterministic replay verification or claim scores are tamper-proof. Outside the RUN host, leaderboard calls may be unavailable while gameplay remains playable.

## Food Legends and achievements

The Food Legends gallery displays in-game achievement progress, including Flawless Fighter (defeat a main boss without taking damage during that boss encounter). Achievement records are game progress only. **NFT claiming is not currently available in the game.** The gallery does not submit a contract transaction or request an achievement attestation.

## Wallet connection

The HUD includes an optional injected EVM wallet connection control. It supports provider discovery through EIP-1193 and EIP-6963 where available, shows the connected address, and detects/switches to X Layer Mainnet (chain ID `196`, currency OKB). Connection state is separate from game achievements. The game does not request signatures or transactions as part of connecting, and wallet connection does not prove achievement eligibility or enable collectible claims.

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
