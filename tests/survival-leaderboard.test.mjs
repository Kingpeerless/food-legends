import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { privateKeyToAccount } from 'viem/accounts';
import submitHandler from '../api/survival-submit.ts';
import leaderboardHandler from '../api/survival-leaderboard.ts';
import { setSurvivalScoreStoreForTests } from '../server/survivalScoreStore.ts';
import { getSurvivalScoreMessage } from '../src/game/survivalScoreMessage.ts';

const firstAccount = privateKeyToAccount('0x' + '3'.repeat(64));
const secondAccount = privateKeyToAccount('0x' + '4'.repeat(64));

function uuid(number) {
    return `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
}

function useMemoryStore() {
    const rows = new Map();
    setSurvivalScoreStoreForTests({
        async insert(value) {
            if (rows.has(value.runId)) return false;
            rows.set(value.runId, { ...value, submittedAt: new Date().toISOString() });
            return true;
        },
        async leaderboard(limit) {
            const best = new Map();
            for (const row of rows.values()) {
                const previous = best.get(row.walletAddress);
                if (!previous || row.score > previous.score
                    || (row.score === previous.score && row.wave > previous.wave)
                    || (row.score === previous.score && row.wave === previous.wave && row.duration < previous.duration)) {
                    best.set(row.walletAddress, row);
                }
            }
            return [...best.values()]
                .sort((a, b) => b.score - a.score || b.wave - a.wave || a.duration - b.duration
                    || b.enemiesDefeated - a.enemiesDefeated || a.submittedAt.localeCompare(b.submittedAt))
                .slice(0, limit)
                .map((row, index) => ({ ...row, rank: index + 1 }));
        },
    });
    return rows;
}

function request(url, method, body) {
    return new Request(url, {
        method,
        headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
}

async function signedSubmission(account, overrides = {}) {
    const value = {
        runId: uuid(1),
        walletAddress: account.address.toLowerCase(),
        score: 12500,
        duration: 245,
        wave: 8,
        enemiesDefeated: 48,
        signedAt: Math.floor(Date.now() / 1000),
        ...overrides,
    };
    const signature = await account.signMessage({ message: getSurvivalScoreMessage(value) });
    return { ...value, signature };
}

afterEach(() => setSurvivalScoreStoreForTests(null));

test('accepts a valid wallet-signed Survival submission and returns it on the board', async () => {
    useMemoryStore();
    const body = await signedSubmission(firstAccount);
    const response = await submitHandler.fetch(request('https://food-legends.example/api/survival-submit', 'POST', body));
    assert.equal(response.status, 201);
    const result = await response.json();
    assert.equal(result.accepted, true);
    assert.equal(result.verified, false);

    const boardResponse = await leaderboardHandler.fetch(request('https://food-legends.example/api/survival-leaderboard', 'GET'));
    assert.equal(boardResponse.status, 200);
    const board = await boardResponse.json();
    assert.equal(board.entries.length, 1);
    assert.equal(board.entries[0].walletAddress, firstAccount.address.toLowerCase());
    assert.equal(board.entries[0].score, 12500);
});

test('rejects a signature from a different wallet and stale signed submissions', async () => {
    useMemoryStore();
    const wrongWallet = await signedSubmission(firstAccount, { walletAddress: secondAccount.address.toLowerCase() });
    assert.equal((await submitHandler.fetch(request('https://food-legends.example/api/survival-submit', 'POST', wrongWallet))).status, 403);

    const stale = await signedSubmission(firstAccount, { runId: uuid(2), signedAt: Math.floor(Date.now() / 1000) - 600 });
    assert.equal((await submitHandler.fetch(request('https://food-legends.example/api/survival-submit', 'POST', stale))).status, 401);
});

test('rejects invalid stats and duplicate run IDs', async () => {
    useMemoryStore();
    const invalid = await signedSubmission(firstAccount, { score: 1_000_000_001 });
    assert.equal((await submitHandler.fetch(request('https://food-legends.example/api/survival-submit', 'POST', invalid))).status, 400);

    const body = await signedSubmission(firstAccount, { runId: uuid(3) });
    const first = await submitHandler.fetch(request('https://food-legends.example/api/survival-submit', 'POST', body));
    const second = await submitHandler.fetch(request('https://food-legends.example/api/survival-submit', 'POST', body));
    assert.equal(first.status, 201);
    assert.equal(second.status, 409);
});

test('leaderboard keeps only each wallet best score and validates the read endpoint', async () => {
    const rows = useMemoryStore();
    const first = await signedSubmission(firstAccount, { runId: uuid(4), score: 9000, wave: 6 });
    const faster = await signedSubmission(firstAccount, { runId: uuid(5), score: 15000, wave: 9 });
    const other = await signedSubmission(secondAccount, { runId: uuid(6), score: 12000, wave: 8 });
    for (const body of [first, faster, other]) {
        const response = await submitHandler.fetch(request('https://food-legends.example/api/survival-submit', 'POST', body));
        assert.equal(response.status, 201);
    }
    assert.equal(rows.size, 3);
    const response = await leaderboardHandler.fetch(request('https://food-legends.example/api/survival-leaderboard?limit=5', 'GET'));
    const board = await response.json();
    assert.equal(board.entries.length, 2);
    assert.equal(board.entries[0].walletAddress, firstAccount.address.toLowerCase());
    assert.equal(board.entries[0].score, 15000);
    assert.equal((await leaderboardHandler.fetch(request('https://food-legends.example/api/survival-leaderboard?limit=0', 'GET'))).status, 400);
    assert.equal((await leaderboardHandler.fetch(request('https://food-legends.example/api/survival-leaderboard', 'POST'))).status, 405);
});

test('submit endpoint rejects malformed request bodies', async () => {
    assert.equal((await submitHandler.fetch(request('https://food-legends.example/api/survival-submit', 'GET'))).status, 405);
    assert.equal((await submitHandler.fetch(request('https://food-legends.example/api/survival-submit', 'POST', { score: 1 }))).status, 400);
});
