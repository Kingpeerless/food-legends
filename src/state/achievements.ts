import type { Difficulty } from '../game/options.ts';
import { chapters } from '../game/campaign.ts';

export const achievementDefinitions = {
    firstVictory: { name: 'First Victory', description: 'Defeat your first main boss.' },
    chapterChampion: { name: 'Chapter Champion', description: 'Complete a campaign chapter.' },
    hardHitter: { name: 'Hard-Hitter', description: 'Complete a campaign chapter on Hard difficulty.' },
    flawlessFighter: { name: 'Flawless Fighter', description: 'Defeat a main boss without taking damage during that encounter.' },
    foodLegend: { name: 'Food Legend', description: 'Complete all six campaign chapters.' },
} as const;

export type AchievementId = keyof typeof achievementDefinitions;

export interface AchievementProgress {
    earned: AchievementId[];
    completedChapters: number[];
}

export const emptyAchievementProgress: AchievementProgress = {
    earned: [],
    completedChapters: [],
};

const achievementIds = new Set<string>(Object.keys(achievementDefinitions));

export function readAchievementProgress(value: unknown, unlockedChapter = 0): AchievementProgress {
    const data = value && typeof value === 'object'
        ? value as { earned?: unknown; completedChapters?: unknown }
        : {};
    const highestUnlocked = Number.isInteger(unlockedChapter)
        ? Math.min(chapters.length - 1, Math.max(0, unlockedChapter))
        : 0;
    const earned = Array.isArray(data.earned)
        ? [...new Set(data.earned.filter((id): id is AchievementId => typeof id === 'string' && achievementIds.has(id)))]
        : [];
    const savedChapters = Array.isArray(data.completedChapters)
        ? data.completedChapters.filter((index): index is number =>
            typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < chapters.length,
        )
        : [];
    // Every chapter before the furthest unlocked chapter was completed by the
    // existing campaign flow; retain that history when migrating older saves.
    const completedChapters = [...new Set([
        ...savedChapters,
        ...Array.from({ length: highestUnlocked }, (_, index) => index),
    ])].sort((a, b) => a - b);
    if (completedChapters.length > 0) {
        if (!earned.includes('firstVictory')) earned.push('firstVictory');
        if (!earned.includes('chapterChampion')) earned.push('chapterChampion');
    }

    return { earned, completedChapters };
}

function addEarned(progress: AchievementProgress, ids: readonly AchievementId[]): AchievementProgress {
    const earned = [...new Set([...progress.earned, ...ids])];
    return earned.length === progress.earned.length ? progress : { ...progress, earned };
}

export function recordMainBossVictory(progress: AchievementProgress, flawless: boolean): AchievementProgress {
    return addEarned(progress, flawless
        ? ['firstVictory', 'flawlessFighter']
        : ['firstVictory']);
}

export function recordChapterCompletion(
    progress: AchievementProgress,
    chapterIndex: number,
    difficulty: Difficulty,
): AchievementProgress {
    if (!Number.isInteger(chapterIndex) || chapterIndex < 0 || chapterIndex >= chapters.length) return progress;

    const completedChapters = progress.completedChapters.includes(chapterIndex)
        ? progress.completedChapters
        : [...progress.completedChapters, chapterIndex].sort((a, b) => a - b);
    const allChaptersCompleted = completedChapters.length === chapters.length;
    const earned = [
        'chapterChampion',
        ...(difficulty === 'hard' ? ['hardHitter' as const] : []),
        ...(allChaptersCompleted ? ['foodLegend' as const] : []),
    ] as const;
    const updated = addEarned(progress, earned);

    return completedChapters === progress.completedChapters
        ? updated
        : { ...updated, completedChapters };
}
