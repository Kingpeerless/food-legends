# Architecture
- `src/game/stage.ts` and `GameCanvas.tsx` fit the landscape scene and manage Pixi.
- `src/game/cityScene.ts` runs campaign routes, inputs, combat and boss fights. `campaign.ts` defines the chapters and story; `cityArt.ts` and `chapterArt.ts` draw the streets, gym, factory and bosses.
- `src/ui/Hud.tsx` handles touch controls, status, pause and results. `WeaponShop.tsx` shows the shop and `src/state/shop.ts` handles purchases; `src/state/store.ts` bridges those screens with gameplay.
- `src/sdk/runSdk.ts` handles RUN startup and lifecycle tracking. `src/state/progress.ts` saves the Food Coin balance, heroes, weapons, equipped loadout and upgrades. `src/game/arsenal.ts` defines weapon tradeoffs and pricing. `src/game/pizzaArt.ts` and `friesArt.ts` draw the unlockable heroes and their projectiles. `src/game/options.ts` defines the hero and difficulty choices; `music.ts` plays the campaign and boss tracks.
