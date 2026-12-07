import { useEffect, useState } from 'react';
import '../styles/bossLeaderboard.css';

interface BossLeaderboardEntry {
    rank: number;
    walletAddress: string;
    ticks: number;
    playerHealth: number;
    phase: number;
    replayVersion: number;
    verifiedAt: string;
}

interface BossLeaderboardResponse {
    challenge: string;
    entries: BossLeaderboardEntry[];
}

function shortAddress(value: string): string {
    return `${value.slice(0, 6)}…${value.slice(-4)}`;
}

function formatDuration(ticks: number): string {
    const totalSeconds = ticks / 60;
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = (totalSeconds % 60).toFixed(2).padStart(5, '0');
    return `${minutes}:${seconds}`;
}

export default function BossLeaderboard() {
    const [open, setOpen] = useState(false);
    const [entries, setEntries] = useState<BossLeaderboardEntry[]>([]);
    const [status, setStatus] = useState('Open the board to load verified runs.');
    const [loading, setLoading] = useState(false);
    const [refreshKey, setRefreshKey] = useState(0);

    useEffect(() => {
        if (!open) return;
        let active = true;
        setLoading(true);
        setStatus('Loading verified runs…');

        fetch('/api/boss-leaderboard?limit=10', {
            method: 'GET',
            headers: { Accept: 'application/json' },
            cache: 'no-store',
        }).then(async response => {
            const payload = await response.json() as Partial<BossLeaderboardResponse> & { error?: string };
            if (!response.ok || !Array.isArray(payload.entries)) {
                throw new Error(payload.error || 'Verified leaderboard is unavailable.');
            }
            if (!active) return;
            setEntries(payload.entries);
            setStatus(payload.entries.length ? '' : 'No verified wins yet.');
        }).catch(error => {
            if (!active) return;
            setEntries([]);
            setStatus(error instanceof Error ? error.message : 'Verified leaderboard is unavailable.');
        }).finally(() => {
            if (active) setLoading(false);
        });

        return () => { active = false; };
    }, [open, refreshKey]);

    return <div className="boss-board-control">
        <button
            type="button"
            className="boss-board-trigger"
            aria-expanded={open}
            aria-controls="boss-verified-board"
            onClick={() => setOpen(value => !value)}
        >
            {open ? 'CLOSE BOARD' : 'BOSS BOARD'}
        </button>
        {open && <section id="boss-verified-board" className="boss-board-panel" aria-label="Verified Giant Barbell leaderboard">
            <div className="boss-board-heading">
                <div>
                    <small>GIANT BARBELL · ARCADE</small>
                    <strong>VERIFIED RUNS</strong>
                </div>
                <button type="button" className="boss-board-refresh" onClick={() => setRefreshKey(value => value + 1)} disabled={loading} aria-label="Refresh leaderboard">↻</button>
            </div>
            {loading && <p className="boss-board-status" role="status">Loading verified runs…</p>}
            {!loading && status && <p className="boss-board-status" role="status">{status}</p>}
            {entries.length > 0 && <ol className="boss-board-list">
                {entries.map(entry => <li key={entry.walletAddress}>
                    <span className="boss-board-rank">{entry.rank}.</span>
                    <span className="boss-board-wallet">{shortAddress(entry.walletAddress)}</span>
                    <span className="boss-board-time">{formatDuration(entry.ticks)}</span>
                    <span className="boss-board-health">{entry.playerHealth} HP</span>
                </li>)}
            </ol>}
            <p className="boss-board-note">Server-verified Giant Barbell replays · separate from Survival scores · fastest clear first</p>
        </section>}
    </div>;
}
