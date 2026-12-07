import { getSurvivalLeaderboard } from '../server/survivalScoreStore.ts';

const headers = {
    'Cache-Control': 'public, s-maxage=15, stale-while-revalidate=60',
    'X-Content-Type-Options': 'nosniff',
};

function parseLimit(url: string): number | null {
    const raw = new URL(url).searchParams.get('limit');
    if (raw === null) return 10;
    if (!/^\d+$/.test(raw)) return null;
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value < 1) return null;
    return Math.min(value, 50);
}

export default {
    async fetch(request: Request): Promise<Response> {
        if (request.method !== 'GET') {
            return Response.json({ error: 'method_not_allowed' }, { status: 405, headers: { ...headers, Allow: 'GET' } });
        }
        const limit = parseLimit(request.url);
        if (limit === null) return Response.json({ error: 'invalid_limit' }, { status: 400, headers });
        try {
            const entries = await getSurvivalLeaderboard(limit);
            return Response.json({ board: 'survival', entries }, { status: 200, headers });
        } catch {
            return Response.json({ error: 'leaderboard_unavailable' }, { status: 503, headers: { ...headers, 'Cache-Control': 'no-store' } });
        }
    },
};
