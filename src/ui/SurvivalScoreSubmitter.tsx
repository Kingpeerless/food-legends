import { useEffect, useRef } from 'react';
import { useStore, store } from '../state/store.ts';
import { sdkReady } from '../sdk/runSdk.ts';
import { submitWalletLinkedSurvivalScore } from '../game/survivalLeaderboard.ts';

export default function SurvivalScoreSubmitter() {
    const gameMode = useStore(state => state.gameMode);
    const mode = useStore(state => state.mode);
    const score = useStore(state => state.survival.score);
    const duration = useStore(state => state.survival.duration);
    const wave = useStore(state => state.survival.wave);
    const enemiesDefeated = useStore(state => state.survival.enemiesDefeated);
    const attemptedRun = useRef('');

    useEffect(() => {
        if (gameMode !== 'survival' || mode === 'play') {
            attemptedRun.current = '';
            return;
        }
        if (gameMode !== 'survival' || mode !== 'lost' || sdkReady()) return;

        const runKey = [score, duration, wave, enemiesDefeated].join(':');
        if (attemptedRun.current === runKey) return;
        attemptedRun.current = runKey;

        const current = store.get().survival;
        store.patch({
            survival: {
                ...current,
                submissionStatus: 'submitting',
                submissionMessage: 'Sign your Survival score with your X Layer wallet…',
            },
        });

        const runId = crypto.randomUUID();
        void submitWalletLinkedSurvivalScore(runId, score, Math.max(1, duration), Math.max(1, wave), enemiesDefeated)
            .then(result => {
                store.patch({
                    survival: {
                        ...store.get().survival,
                        submissionStatus: 'submitted',
                        submissionMessage: result.message,
                    },
                });
                window.dispatchEvent(new CustomEvent('food-legends:survival-score-submitted'));
            })
            .catch(error => {
                store.patch({
                    survival: {
                        ...store.get().survival,
                        submissionStatus: 'unavailable',
                        submissionMessage: error instanceof Error ? error.message : 'Survival score submission failed.',
                    },
                });
            });
    }, [gameMode, mode, score, duration, wave, enemiesDefeated]);

    return null;
}
