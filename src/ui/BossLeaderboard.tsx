import { useEffect, useState } from 'react';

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
    return `${value.slice(0, 6)}â€¦${value.slice(-4)}`;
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
        setStatus('Loading verified runsâ€¦');

        fetch('/api/boss-leaderboard?limit=10', {
            method: 'GET',
            headers: { Accept: 'application/json' },
            cache: 'no-store',
        }).then(async response => {
            const payload = await response.json() as Partial<BossLeaderboardResponse> & { error?: string };
    ¶»§q«^