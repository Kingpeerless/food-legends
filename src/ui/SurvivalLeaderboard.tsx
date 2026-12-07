import { useEffect, useState } from 'react';
import { getSurvivalPodium, type SurvivalBoardEntry } from '../game/survivalLeaderboard.ts';

export default function SurvivalLeaderboard({ refreshKey = 0 }: { refreshKey?: number }) {
    const [entries, setEntries] = useState<SurvivalBoardEntry[]>([]);
    const [status, setStatus] = useState('Loading all-time leaderboard…');
    useEffect(() => {
        let active = true;
        setStatus('Loading all-time leaderboard…');
        getSurvivalPodium().then(rows => {
            if (!active) return;
            setEntries(rows);
            setStatus(rows.length ? '' : 'No scores yet.');
        }).catch(error => {
            if (!active) return;
            setEntries([]);
            setStatus(error instanceof Error ? error.message : 'Leaderboard unavailable.');
        });
        return () => { active = false; };
    }, [refreshKey]);
    return <section className="survival-board" aria-label="Survival all-time leaderboard">
        <div className="eyebrow">GLOBAL · ALL TIME</div>
        <h3>SURVIVAL LEADERBOARD</h3>
        {status && <p role="status">{status}</p>}
        {entries.length > 0 && <ol>{entries.map((entry, index) => <li key={`${entry.rank ?? index}:${entry.username}`}>
            <span>{entry.rank ?? index + 1}. {entry.username || 'Player'}</span><b>{entry.score.toLocaleString()}</b>
        </li>)}</ol>}
    </section>;
}
