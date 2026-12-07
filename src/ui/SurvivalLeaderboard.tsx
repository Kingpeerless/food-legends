import { useEffect, useState } from 'react';
import { getSurvivalPodium, type SurvivalBoardEntry } from '../game/survivalLeaderboard.ts';

function shortWallet(address: string): string {
    return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

function formatDuration(seconds: number): string {
    const minutes = Math.floor(seconds / 60);
    return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

export default function SurvivalLeaderboard() {
    const [entries, setEntries] = useState<SurvivalBoardEntry[]>([]);
    const [status, setStatus] = useState('Loading Survival scores…');
    const [refreshKey, setRefreshKey] = useState(0);

    useEffect(() => {
        const refresh = () => setRefreshKey(value => value + 1);
        window.addEventListener('food-legends:survival-score-submitted', refresh);
        return () => window.removeEventListener('food-legends:survival-score-submitted', refresh);
    }, []);

    useEffect(() => {
        let active = true;
        setStatus('Loading Survival scores…');
        getSurvivalPodium().then(rows => {
            if (!active) return;
            setEntries(rows);
            setStatus(rows.length ? '' : 'No submitted Survival scores yet.');
        }).catch(error => {
            if (!active) return;
            setEntries([]);
            setStatus(error instanceof Error ? error.message : 'Survival leaderboard unavailable.');
        });
        return () => { active = false; };
    }, [refreshKey]);

    return <section className="survival-board" aria-label="Survival all-time leaderboard">
        <div className="eyebrow">GLOBAL · ALL TIME</div>
        <h3>SURVIVAL LEADERBOARD</h3>
        {status && <p role="status">{status}</p>}
        {entries.length > 0 && <ol>{entries.map(entry => <li key={entry.walletAddress || entry.username || entry.rank}>
            <span>{entry.rank}. {entry.walletAddress ? shortWallet(entry.walletAddress) : entry.username || 'Player'}
                {entry.wave !== undefined && <small> W{entry.wave} · {formatDuration(entry.duration ?? 0)} · {entry.enemiesDefeated ?? 0} KOs</small>}
            </span>
            <b>{entry.score.toLocaleString()}</b>
        </li>)}</ol>}
        <p className="survival-board-note">Wallet-signed, self-reported gameplay scores · not verified runs or NFT eligibility</p>
    </section>;
}
