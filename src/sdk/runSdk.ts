/**
 * Thin app-shell wrapper around the RUN SDK: readiness check + lifecycle
 * registration. System templates (save, shop, ads, ...) import the SDK
 * directly; this module owns boot-time checks and lifecycle hooks.
 *
 * The SDK starts itself when its /api module loads, so there is no init call
 * to make (the old one is deprecated). The /api module catches its own init
 * errors, so initSdk() checks context, then getProfile(), to confirm that the
 * RUN host answered. Outside the RUN host (plain `vite dev` in a browser) the
 * app must boot and run anyway.
 *
 * Every RundotGameAPI call can reject, and an unhandled rejection crashes the
 * game. Catch errors at every SDK boundary.
 */
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
// Type-only import from the package root (the /api entry doesn't re-export it);
// erased at build time, so no extra runtime code is pulled in.
import type { Subscription } from '@series-inc/rundot-game-sdk';

export function event(name: string, props?: Record<string, string | number | boolean>) {
    if (!_ready) return;
    try { void RundotGameAPI.analytics.recordCustomEvent(name, props).catch(() => {}); } catch { /* preview without host */ }
}

let _ready = false;
let telemetryLifecyclesRegistered = false;

/** True only when the real RUN host (not the SDK's standalone mock) answered. */
export function sdkReady(): boolean {
    return _ready;
}

/**
 * Check whether the automatic SDK start reached the RUN host. Call once,
 * first thing in boot. Never throws: local dev without the host logs a
 * warning and the game runs SDK-less (storage/IAP/etc. degrade in their own
 * modules).
 */
export async function initSdk(): Promise<boolean> {
    try {
        if (!RundotGameAPI.context || RundotGameAPI.isMock()) {
            _ready = false;
            return false;
        }
        if (!RundotGameAPI.getProfile) {
            throw new Error('RUN host initialization did not complete');
        }
        RundotGameAPI.getProfile();
        _ready = true;
        if (!telemetryLifecyclesRegistered) {
            telemetryLifecyclesRegistered = true;
            registerLifecycles({onPause:()=>event('game_paused'),onResume:()=>event('game_resumed'),onSleep:()=>event('game_sleep'),onQuit:()=>event('game_quit')});
        }
    } catch (err) {
        _ready = false;
        console.warn('[runSdk] RUN host is unavailable; running without it (local dev?)', err);
    }
    return _ready;
}

/**
 * Lifecycle callbacks are `() => void` per the SDK types. Async handlers are
 * fine to pass: a Promise-returning function is assignable where a void
 * return is expected (the SDK just won't await it).
 */
export type LifecycleCallback = () => void;

/** All six hooks are optional. See registerLifecycles for what each means. */
export interface LifecycleConfig {
    onPause?: LifecycleCallback;
    onResume?: LifecycleCallback;
    onSleep?: LifecycleCallback;
    onAwake?: LifecycleCallback;
    onQuit?: LifecycleCallback;
    onBackButton?: LifecycleCallback;
}

/**
 * Register host lifecycle callbacks. All six hooks are optional; each SDK
 * hook returns an { unsubscribe() } handle, collected so hot-reload / scene
 * swaps can detach cleanly.
 *
 * Hook meanings (SDK docs):
 *   onPause/onResume — host overlay or brief focus loss: pause/resume loops + audio
 *   onSleep/onAwake  — long background suspend: persist progress / refresh stale data
 *   onQuit           — host teardown: last-chance flush (may NOT fire on hard close)
 *   onBackButton     — Android back button (no-op elsewhere); without a handler the
 *                      host quits by default — call RundotGameAPI.requestPopOrQuit()
 *                      yourself when your in-game back navigation is exhausted
 */
export function registerLifecycles(
    { onPause, onResume, onSleep, onAwake, onQuit, onBackButton }: LifecycleConfig = {}
): { unsubscribeAll(): void } {
    const subs: Subscription[] = [];
    if (!_ready) return { unsubscribeAll() {} };
    const hook = (name: keyof LifecycleConfig, cb: LifecycleCallback | undefined) => {
        if (!cb) return;
        try {
            subs.push(RundotGameAPI.lifecycles[name](cb));
        } catch (err) {
            console.warn(`[runSdk] lifecycles.${name} registration failed`, err);
        }
    };
    hook('onPause', onPause);
    hook('onResume', onResume);
    hook('onSleep', onSleep);
    hook('onAwake', onAwake);
    hook('onQuit', onQuit);
    hook('onBackButton', onBackButton);
    return {
        unsubscribeAll() {
            for (const s of subs) {
                try { s?.unsubscribe?.(); } catch { /* already gone */ }
            }
            subs.length = 0;
        },
    };
}
