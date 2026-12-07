import { useEffect, useRef } from 'react';
import { achievementDefinitions, type AchievementId } from '../state/achievements.ts';
import { useStore } from '../state/store.ts';

const achievementIcons: Record<AchievementId, string> = {
    firstVictory: '⚔',
    chapterChampion: '🏆',
    hardHitter: '🥊',
    flawlessFighter: '🛡',
    foodLegend: '👑',
};

interface CollectiblesGalleryProps {
    open: boolean;
    onClose: () => void;
}

export default function CollectiblesGallery({ open, onClose }: CollectiblesGalleryProps) {
    const achievementProgress = useStore((state) => state.achievementProgress);
    const dialog = useRef<HTMLDialogElement>(null);
    const earned = new Set(achievementProgress.earned);
    const ids = Object.keys(achievementDefinitions) as AchievementId[];
    const unlockedCount = ids.filter((id) => earned.has(id)).length;

    useEffect(() => {
        const element = dialog.current;
        if (!element) return;
        if (open && !element.open) element.showModal();
        else if (!open && element.open) element.close();
    }, [open]);

    return (
        <dialog
            ref={dialog}
            className="collection-dialog"
            aria-labelledby="collection-title"
            onCancel={() => onClose()}
            onClick={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <header className="collection-header">
                <div>
                    <div className="eyebrow">★ &nbsp; JUNK FOOD WORLD HALL OF FAME</div>
                    <h2 id="collection-title">Food Legends</h2>
                    <p>Big wins. Legendary bites. How far have you made it?</p>
                </div>
                <button type="button" className="collection-close" onClick={onClose} aria-label="Close Food Legends gallery">×</button>
            </header>

            <div className="collection-progress">
                <div className="collection-progress-copy">
                    <span>YOUR COLLECTION</span>
                    <strong>{unlockedCount} <i>/ {ids.length} unlocked</i></strong>
                </div>
                <div
                    className="collection-track"
                    role="progressbar"
                    aria-label="Achievements unlocked"
                    aria-valuemin={0}
                    aria-valuemax={ids.length}
                    aria-valuenow={unlockedCount}
                >
                    <i style={{ transform: `scaleX(${unlockedCount / ids.length})` }} />
                </div>
            </div>

            <div className="collection-grid">
                {ids.map((id) => {
                    const item = achievementDefinitions[id];
                    const isEarned = earned.has(id);
                    return (
                        <article className={`collection-card${isEarned ? ' earned' : ' locked'}`} key={id}>
                            <div className="collection-medal" aria-hidden="true">{achievementIcons[id]}</div>
                            <div className="collection-card-copy">
                                <div className="collection-card-state">{isEarned ? '★ UNLOCKED' : '◆ LOCKED'}</div>
                                <h3>{item.name}</h3>
                                <p>{item.description}</p>
                            </div>
                            <span className="collection-check" aria-hidden="true">{isEarned ? '✓' : '•'}</span>
                        </article>
                    );
                })}
            </div>
            <footer className="collection-footer">Keep playing to fill your shelf!</footer>
        </dialog>
    );
}
