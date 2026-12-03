import React from 'react';
import { createRoot } from 'react-dom/client';
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import App from './ui/App.tsx';
import { store } from './state/store.ts';
import { event, initSdk, registerLifecycles, sdkReady } from './sdk/runSdk.ts';
import { warmAssets } from './assets/preload.ts';
import { flushProgress, loadProgress } from './state/progress.ts';
import { setShop } from './state/shop.ts';
import './styles/app.css';

/**
 * Boot sequence. The ORDER here matters — it's the pattern production RUN
 * games use. Keep the numbered steps in this order; add your own work at the
 * marked points.
 */
async function boot() {
    // 1. SDK readiness first. The SDK starts itself on import; this checks
    //    that the RUN host answered. Never throws (local dev outside the host).
    await initSdk();

    // 2. ADAPT: load persisted progress before first render, so the first
    //    screen can reflect real progress instead of popping in after a beat.
    //    Add the rundot-feature-save system and call saveSystem.load() here
    //    (one read of RundotGameAPI.appStorage). If the game is localized,
    //    restore the language here too — before any UI renders.

    await loadProgress();

    // 3. Mount React. `phase` starts at 'loading', so this paints the
    //    loading screen (progress bar at 0%).
    createRoot(document.getElementById('root')!).render(
        <React.StrictMode>
            <App />
        </React.StrictMode>
    );

    // 4. Lift the boot cover once the loading screen has actually painted
    //    (double-rAF = after the next rendered frame). Asset warming continues
    //    behind it — the player watches the progress bar, not a black screen.
    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            const cover = document.getElementById('boot-cover');
            if (!cover) return;
            cover.classList.add('hidden');
            setTimeout(() => cover.remove(), 400); // matches the CSS transition
        });
    });

    // 5. Warm all critical assets (see src/assets/manifest.ts). Deferred
    //    assets keep loading in the background after this resolves.
    await warmAssets((p) => store.patch({ loadProgress: p }));

    // 6. Loading done — straight into play, not the menu. Games that open on
    //    gameplay retain far better than games that open on a title screen or
    //    a Play button; the menu stays reachable from game over / quit.
    store.patch({ phase: 'playing' });

    // 7. Host lifecycle hooks. Register AFTER boot so handlers never race
    //    half-initialized state.
    //    Rules: onPause is the save point (RUN sends it whenever the player
    //    leaves). Lifecycle callbacks are not awaited, so start the save
    //    there and do not return a promise from a handler. onSleep/onQuit are
    //    extra best-effort triggers. Never fire fresh SDK RPCs (e.g.
    //    scheduling notifications) from onSleep/onQuit.
    registerLifecycles({
        onPause: () => {
            store.patch({ paused: true });
            flushProgress();
        },
        onResume: () => store.patch({ paused: false }),
        onBackButton: () => { const s = store.get(); if (s.shopOpen) { setShop(false,'system_back'); return; } if (s.mode === 'play') { store.patch({ stopped: !s.stopped }); event(s.stopped ? 'menu_resumed' : 'menu_paused', { source: 'system_back' }); } },
        onSleep: () => {
            // ADAPT: same flush (best-effort; onPause already covers it).
        },
        onQuit: () => {
            // ADAPT: same flush (best-effort; may not finish on a hard close).
        },
    });

    // 8. Post-boot, fire-and-forget work goes here — analytics boot event,
    //    server time refresh, notification re-arming, subscription status
    //    refresh. None of it should block or throw into this function.
    if (sdkReady()) {
        try {
            RundotGameAPI.analytics.recordCustomEvent('game_loaded');
            RundotGameAPI.analytics.trackFunnelStep(1, 'game_loaded', 'boot', 1);
        } catch (err) {
            console.warn('[Main] boot analytics failed', err);
        }
    }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
else boot();
