import test from 'node:test';
import assert from 'node:assert/strict';
import { privateKeyToAccount } from 'viem/accounts';
import issueHandler from '../api/boss-challenge.ts';
import verifyHandler from '../api/boss-challenge-verify.ts';
import leaderboardHandler from '../api/boss-leaderboard.ts';
import { setChallengeStoreAdapterForTests, persistIssuedChallenge, isValidVerifiedRun } from '../server/bossChallengeStore.ts';
import {
  GIANT_BARBELL_CHALLENGE_TTL_SECONDS,
  getWalletChallengeMessage,
  deriveBossAchievementFields,
  issueGiantBarbellChallenge,
  normalizeWalletAddress,
  verifyGiantBarbellChallengeToken,
} from '../server/bossChallenge.ts';
import {
  BOSS_ENCOUNTER_REPLAY_VERSION,
  GIANT_BARBELL_CHALLENGE,
} from '../src/game/simulation/bossEncounter.ts';

const SECRET = 'test-secret-with-at-least-32-bytes-for-hmac';
const account = privateKeyToAccount('0x' + '1'.repeat(64));
const originalSecret = process.env.BOSS_CHALLENGE_SECRET;

function setSecret(value = SECRET) {
  process.env.BOSS_CHALLENGE_SECRET = value;
}

test.afterEach(() => setChallengeStoreAdapterForTests(null));

function useMemoryChallengeStore(options = {}) {
  const rows = new Map();
  setChallengeStoreAdapterForTests({
    async persistIssuedChallenge(id, token, walletAddress, issuedAt, expiresAt) {
      rows.set(id, { token, walletAddress, issuedAt, expiresAt, status: 'issued', attempts: 0 });
    },
    async claimChallenge(id, token, walletAddress) {
      if (options.failOn === 'claimChallenge') throw new Error('simulated storage failure');
      const row = rows.get(id);
      if (!row || row.token !== token || row.walletAddress !== walletAddress) return { claimed: false, reason: 'not_found' };
      if (row.expiresAt * 1000 <= Date.now()) return { claimed: false, reason: 'expired' };
      if (row.status === 'consumed') return { claimed: false, reason: 'consumed' };
      if (row.status === 'processing') return { claimed: false, reason: 'busy' };
      if (row.status === 'locked' || row.attempts >= 5) return { claimed: false, reason: 'attempt_limit' };
      row.status = 'processing';
      row.attempts += 1;
      return { claimed: true, attempts: row.attempts };
    },
    async finishChallenge(id, succeeded, verifiedRun) {
      if (options.failOn === 'finishChallenge') throw new Error('simulated storage failure');
      const row = rows.get(id);
      if (!row || row.status !== 'processing') return false;
      row.status = succeeded ? 'consumed' : row.attempts >= 5 ? 'locked' : 'issued';
      if (succeeded && verifiedRun) {
        row.verifiedRun = {
          ...verifiedRun,
          walletAddress: row.walletAddress,
          verifiedAt: new Date().toISOString(),
        };
      }
      return true;
    },
    async getVerifiedLeaderboard(limit) {
      const bestByWallet = new Map();
      for (const row of rows.values()) {
        if (!row.verifiedRun) continue;
        const current = bestByWallet.get(row.walletAddress);
        const candidate = row.verifiedRun;
        if (!current
          || candidate.ticks < current.ticks
          || (candidate.ticks === current.ticks && candidate.playerHealth > current.playerHealth)
          || (candidate.ticks === current.ticks && candidate.playerHealth === current.playerHealth
            && candidate.verifiedAt < current.verifiedAt)) {
          bestByWallet.set(row.walletAddress, candidate);
        }
      }
      return [...bestByWallet.values()]
        .sort((a, b) => a.ticks - b.ticks
          || b.playerHealth - a.playerHealth
          || a.verifiedAt.localeCompare(b.verifiedAt)
          || a.walletAddress.localeCompare(b.walletAddress))
        .slice(0, limit)
        .map((entry, index) => ({
          rank: index + 1,
          walletAddress: entry.walletAddress,
          ticks: entry.ticks,
          playerHealth: entry.playerHealth,
          phase: entry.phase,
          replayVersion: entry.replayVersion,
          verifiedAt: entry.verifiedAt,
        }));
    },
  });
  return rows;
}

function request(method, body) {
  return new Request('https://food-legends.example/api/boss-challenge', {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

test('wallet addresses are normalized and invalid values are rejected', () => {
  assert.equal(normalizeWalletAddress(account.address.toUpperCase().replace('0X', '0x')), account.address.toLowerCase());
  assert.equal(normalizeWalletAddress('0x0000000000000000000000000000000000000000'), null);
  assert.equal(normalizeWalletAddress('0x1234'), null);
});

test('issued challenge binds the wallet, unique ID, expiry and fixed configuration', async () => {
  const first = await issueGiantBarbellChallenge(SECRET, account.address, 1_800_000_000_000);
  const second = await issueGiantBarbellChallenge(SECRET, account.address, 1_800_000_000_000);
  assert.notEqual(first.challengeId, second.challengeId);
  assert.equal(first.walletAddress, account.address.toLowerCase());
  assert.equal(first.challenge, GIANT_BARBELL_CHALLENGE);
  assert.equal(first.replayVersion, BOSS_ENCOUNTER_REPLAY_VERSION);
  assert.equal(first.expiresAt - first.issuedAt, GIANT_BARBELL_CHALLENGE_TTL_SECONDS);
  assert.deepEqual(first.configuration, {
    hero: 'burger',
    weapon: 'standard',
    difficulty: 'arcade',
    upgrades: { power: 0, speed: 0, range: 0 },
    arena: 'flat-v1',
  });
  assert.ok(first.token.length < 2048);
  assert.ok(await verifyGiantBarbellChallengeToken(first.token, SECRET, 1_800_000_001_000));
});

test('challenge token accepts only the right secret and valid expiry', async () => {
  const issued = await issueGiantBarbellChallenge(SECRET, account.address, 1_800_000_000_000);
  assert.ok(await verifyGiantBarbellChallengeToken(issued.token, SECRET, 1_800_000_001_000));
  assert.equal(await verifyGiantBarbellChallengeToken(issued.token, 'wrong-secret-also-over-32-bytes', 1_800_000_001_000), null);
  assert.equal(await verifyGiantBarbellChallengeToken(issued.token, SECRET, 1_800_000_000_000 + 16 * 60_000), null);
  const signatureStart = issued.token.indexOf('.') + 1;
  const firstSignatureChar = issued.token[signatureStart];
  const changedSignature = issued.token.slice(0, signatureStart)
    + (firstSignatureChar === 'A' ? 'B' : 'A')
    + issued.token.slice(signatureStart + 1);
  assert.equal(await verifyGiantBarbellChallengeToken(changedSignature, SECRET, 1_800_000_001_000), null);
  assert.equal(await verifyGiantBarbellChallengeToken('not-a-token', SECRET), null);
});

test('weak secrets and invalid clocks cannot issue challenges', async () => {
  await assert.rejects(issueGiantBarbellChallenge('short', account.address), /32 bytes/);
  await assert.rejects(issueGiantBarbellChallenge(SECRET, 'not-a-wallet'), /wallet address/);
  await assert.rejects(issueGiantBarbellChallenge(SECRET, account.address, -1), /issue time/);
});

test('issue endpoint refuses non-POST and missing secret', async () => {
  const previous = process.env.BOSS_CHALLENGE_SECRET;
  try {
    setSecret();
    assert.equal((await issueHandler.fetch(request('GET'))).status, 405);
    delete process.env.BOSS_CHALLENGE_SECRET;
    const unavailable = await issueHandler.fetch(request('POST'));
    assert.equal(unavailable.status, 503);
    assert.equal((await unavailable.json()).error, 'challenge_service_unavailable');
  } finally {
    if (previous === undefined) delete process.env.BOSS_CHALLENGE_SECRET;
    else process.env.BOSS_CHALLENGE_SECRET = previous;
  }
});

test('issue endpoint returns a signed challenge without caching it', async () => {
  const previous = process.env.BOSS_CHALLENGE_SECRET;
  try {
    setSecret();
    useMemoryChallengeStore();
    const response = await issueHandler.fetch(request('POST', { walletAddress: account.address }));
    assert.equal(response.status, 201);
    assert.equal(response.headers.get('cache-control'), 'no-store, max-age=0');
    const challenge = await response.json();
    assert.ok(await verifyGiantBarbellChallengeToken(challenge.token, SECRET));
    assert.equal(challenge.challenge, GIANT_BARBELL_CHALLENGE);
    assert.equal(challenge.walletAddress, account.address.toLowerCase());
  } finally {
    if (previous === undefined) delete process.env.BOSS_CHALLENGE_SECRET;
    else process.env.BOSS_CHALLENGE_SECRET = previous;
  }
});

test('verification endpoint rejects malformed requests and invalid tokens', async () => {
  const previous = process.env.BOSS_CHALLENGE_SECRET;
  try {
    setSecret();
    assert.equal((await verifyHandler.fetch(request('GET'))).status, 405);
    assert.equal((await verifyHandler.fetch(request('POST', { challengeToken: 'x' }))).status, 400);
    const response = await verifyHandler.fetch(request('POST', {
      challengeToken: 'not-a-token',
      walletSignature: '0x' + '0'.repeat(130),
      replay: {},
    }));
    assert.equal(response.status, 401);
  } finally {
    if (previous === undefined) delete process.env.BOSS_CHALLENGE_SECRET;
    else process.env.BOSS_CHALLENGE_SECRET = previous;
  }
});

test('verification rejects a valid signature from a different wallet', async () => {
  const previous = process.env.BOSS_CHALLENGE_SECRET;
  useMemoryChallengeStore();
  try {
    setSecret();
    const challenge = await issueGiantBarbellChallenge(SECRET, account.address);
    await persistIssuedChallenge(challenge.challengeId, challenge.token, challenge.walletAddress, challenge.issuedAt, challenge.expiresAt);
    const otherAccount = privateKeyToAccount('0x' + '2'.repeat(64));
    const wrongSignature = await otherAccount.signMessage({ message: getWalletChallengeMessage(challenge.token) });
    const response = await verifyHandler.fetch(request('POST', {
      challengeToken: challenge.token,
      walletSignature: wrongSignature,
      replay: {},
    }));
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error, 'wallet_signature_mismatch');
  } finally {
    if (previous === undefined) delete process.env.BOSS_CHALLENGE_SECRET;
    else process.env.BOSS_CHALLENGE_SECRET = previous;
  }
});

test('verification rejects an invalid wallet signature', async () => {
  const previous = process.env.BOSS_CHALLENGE_SECRET;
  try {
    setSecret();
    const rows = useMemoryChallengeStore();
    const challenge = await issueGiantBarbellChallenge(SECRET, account.address);
    await persistIssuedChallenge(challenge.challengeId, challenge.token, challenge.walletAddress, challenge.issuedAt, challenge.expiresAt);
    const validSignature = await account.signMessage({ message: getWalletChallengeMessage(challenge.token) });
    const badSignature = `${validSignature.slice(0, -1)}${validSignature.endsWith('0') ? '1' : '0'}`;
    const response = await verifyHandler.fetch(request('POST', {
      challengeToken: challenge.token,
      walletSignature: badSignature,
      replay: { version: 1, challenge: GIANT_BARBELL_CHALLENGE, frames: [{ move: 0, jump: false, fire: false }] },
    }));
    assert.ok(response.status === 401 || response.status === 403);
    assert.notEqual(rows.get(challenge.challengeId).status, 'consumed');
  } finally {
    if (previous === undefined) delete process.env.BOSS_CHALLENGE_SECRET;
    else process.env.BOSS_CHALLENGE_SECRET = previous;
  }
});

test('verification endpoint derives the win from replayed inputs', async () => {
  const previous = process.env.BOSS_CHALLENGE_SECRET;
  try {
    setSecret();
    const rows = useMemoryChallengeStore();
    const challenge = await issueGiantBarbellChallenge(SECRET, account.address);
    await persistIssuedChallenge(challenge.challengeId, challenge.token, challenge.walletAddress, challenge.issuedAt, challenge.expiresAt);
    const walletSignature = await account.signMessage({ message: getWalletChallengeMessage(challenge.token) });
    const replay = {
      version: BOSS_ENCOUNTER_REPLAY_VERSION,
      challenge: GIANT_BARBELL_CHALLENGE,
      frames: Array.from({ length: 1400 }, (_, tick) => ({
        move: tick % 240 < 120 ? 1 : -1,
        jump: tick % 90 < 7,
        fire: true,
      })),
    };
    const response = await verifyHandler.fetch(request('POST', {
      challengeToken: challenge.token,
      walletSignature,
      replay,
    }));
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.challengeId, challenge.challengeId);
    assert.equal(result.walletAddress, account.address.toLowerCase());
    assert.equal(result.verified, true);
    assert.equal(result.result.status, 'won');
    assert.ok(result.result.playerHealth > 0);
    assert.equal(result.bossDefeated, true);
    assert.equal(result.noDamage, false);
    assert.equal(result.flawlessFighterEligible, false);
    const storedChallenge = rows.get(challenge.challengeId);
    assert.equal(storedChallenge.status, 'consumed');
    assert.deepEqual(
      {
        ticks: storedChallenge.verifiedRun.ticks,
        playerHealth: storedChallenge.verifiedRun.playerHealth,
        phase: storedChallenge.verifiedRun.phase,
        replayVersion: storedChallenge.verifiedRun.replayVersion,
        challenge: storedChallenge.verifiedRun.challenge,
        configurationId: storedChallenge.verifiedRun.configurationId,
        bossDefeated: storedChallenge.verifiedRun.bossDefeated,
        noDamage: storedChallenge.verifiedRun.noDamage,
        walletAddress: storedChallenge.verifiedRun.walletAddress,
      },
      {
        ticks: result.result.ticks,
        playerHealth: result.result.playerHealth,
        phase: result.result.phase,
        replayVersion: BOSS_ENCOUNTER_REPLAY_VERSION,
        challenge: GIANT_BARBELL_CHALLENGE,
        configurationId: 'burger-standard-arcade-no-upgrades-flat-v1',
        bossDefeated: true,
        noDamage: false,
        walletAddress: account.address.toLowerCase(),
      },
    );
    const boardResponse = await leaderboardHandler.fetch(new Request('https://food-legends.example/api/boss-leaderboard'));
    assert.equal(boardResponse.status, 200);
    const board = await boardResponse.json();
    assert.equal(board.entries.length, 1);
    assert.equal(board.entries[0].walletAddress, account.address.toLowerCase());
    assert.equal(board.entries[0].ticks, result.result.ticks);
    const replayed = await verifyHandler.fetch(request('POST', { challengeToken: challenge.token, walletSignature, replay }));
    assert.equal(replayed.status, 409);
    assert.equal((await replayed.json()).error, 'challenge_already_used');
  } finally {
    if (previous === undefined) delete process.env.BOSS_CHALLENGE_SECRET;
    else process.env.BOSS_CHALLENGE_SECRET = previous;
  }
});

test('server derivation marks a full-health replay-v1 victory eligible', () => {
  const derived = deriveBossAchievementFields({
    status: 'won', reason: 'boss_defeated', ticks: 900, bossHealth: 0, playerHealth: 100, phase: 2,
  }, 1);
  assert.deepEqual(derived, {
    challenge: GIANT_BARBELL_CHALLENGE,
    configurationId: 'burger-standard-arcade-no-upgrades-flat-v1',
    bossDefeated: true,
    noDamage: true,
  });
  assert.equal(derived.bossDefeated && derived.noDamage, true);
});

test('verified-run write validation requires explicit supported achievement fields', () => {
  const valid = {
    ticks: 900,
    playerHealth: 100,
    phase: 2,
    replayVersion: 1,
    challenge: GIANT_BARBELL_CHALLENGE,
    configurationId: 'burger-standard-arcade-no-upgrades-flat-v1',
    bossDefeated: true,
    noDamage: true,
  };
  assert.equal(isValidVerifiedRun(valid), true);
  assert.equal(isValidVerifiedRun({ ...valid, noDamage: false }), false);
  assert.equal(isValidVerifiedRun({ ...valid, replayVersion: 2 }), false);
  assert.equal(isValidVerifiedRun({ ...valid, challenge: undefined }), false);
  assert.equal(isValidVerifiedRun(undefined), false);
});

test('achievement derivation rejects damage, losses, zero health, and unknown versions', () => {
  const base = { status: 'won', reason: 'boss_defeated', ticks: 900, bossHealth: 0, playerHealth: 100, phase: 2 };
  assert.equal(deriveBossAchievementFields({ ...base, playerHealth: 75 }, 1).noDamage, false);
  assert.equal(deriveBossAchievementFields({ ...base, status: 'lost', playerHealth: 100 }, 1).bossDefeated, false);
  assert.equal(deriveBossAchievementFields({ ...base, playerHealth: 0 }, 1).noDamage, false);
  assert.equal(deriveBossAchievementFields(base, 2).noDamage, false);
});

test('client achievement flags are rejected and never trusted', async () => {
  const previous = process.env.BOSS_CHALLENGE_SECRET;
  try {
    setSecret();
    useMemoryChallengeStore();
    const challenge = await issueGiantBarbellChallenge(SECRET, account.address);
    const signature = await account.signMessage({ message: getWalletChallengeMessage(challenge.token) });
    const response = await verifyHandler.fetch(request('POST', {
      challengeToken: challenge.token,
      walletSignature: signature,
      replay: { version: 1, challenge: GIANT_BARBELL_CHALLENGE, frames: [{ move: 0, jump: false, fire: false }], no_damage: true },
      boss_defeated: true,
      no_damage: true,
    }));
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, 'invalid_request_shape');
  } finally {
    if (previous === undefined) delete process.env.BOSS_CHALLENGE_SECRET;
    else process.env.BOSS_CHALLENGE_SECRET = previous;
  }
});

test('expired stored challenges cannot be verified', async () => {
  const previous = process.env.BOSS_CHALLENGE_SECRET;
  const rows = useMemoryChallengeStore();
  try {
    setSecret();
    const challenge = await issueGiantBarbellChallenge(SECRET, account.address);
    await persistIssuedChallenge(challenge.challengeId, challenge.token, challenge.walletAddress, challenge.issuedAt, challenge.expiresAt);
    rows.get(challenge.challengeId).expiresAt = Math.floor(Date.now() / 1000) - 1;
    const signature = await account.signMessage({ message: getWalletChallengeMessage(challenge.token) });
    const response = await verifyHandler.fetch(request('POST', {
      challengeToken: challenge.token, walletSignature: signature,
      replay: { version: 1, challenge: GIANT_BARBELL_CHALLENGE, frames: [{ move: 0, jump: false, fire: false }] },
    }));
    assert.equal(response.status, 401);
  } finally {
    if (previous === undefined) delete process.env.BOSS_CHALLENGE_SECRET;
    else process.env.BOSS_CHALLENGE_SECRET = previous;
  }
});

test('failed and zero-health replays do not create verified runs', async () => {
  const previous = process.env.BOSS_CHALLENGE_SECRET;
  try {
    setSecret();
    const rows = useMemoryChallengeStore();
    for (const frames of [
      Array.from({ length: 1200 }, () => ({ move: 0, jump: false, fire: false })),
      Array.from({ length: 7200 }, () => ({ move: 0, jump: false, fire: false })),
    ]) {
      const challenge = await issueGiantBarbellChallenge(SECRET, account.address);
      await persistIssuedChallenge(challenge.challengeId, challenge.token, challenge.walletAddress, challenge.issuedAt, challenge.expiresAt);
      const signature = await account.signMessage({ message: getWalletChallengeMessage(challenge.token) });
      const response = await verifyHandler.fetch(request('POST', {
        challengeToken: challenge.token, walletSignature: signature,
        replay: { version: 1, challenge: GIANT_BARBELL_CHALLENGE, frames },
      }));
      assert.equal(response.status, 200);
      assert.equal((await response.json()).verified, false);
      assert.equal(rows.get(challenge.challengeId).verifiedRun, undefined);
    }
  } finally {
    if (previous === undefined) delete process.env.BOSS_CHALLENGE_SECRET;
    else process.env.BOSS_CHALLENGE_SECRET = previous;
  }
});

test('database failures claiming or atomically persisting a run return unavailable', async () => {
  const previous = process.env.BOSS_CHALLENGE_SECRET;
  try {
    setSecret();
    const challenge = await issueGiantBarbellChallenge(SECRET, account.address);
    const signature = await account.signMessage({ message: getWalletChallengeMessage(challenge.token) });
    const payload = {
      challengeToken: challenge.token,
      walletSignature: signature,
      replay: { version: 1, challenge: GIANT_BARBELL_CHALLENGE, frames: Array.from({ length: 1400 }, (_, t) => ({ move: t % 240 < 120 ? 1 : -1, jump: t % 90 < 7, fire: true })) },
    };
    for (const failingMethod of ['claimChallenge', 'finishChallenge']) {
      useMemoryChallengeStore({ failOn: failingMethod });
      await persistIssuedChallenge(challenge.challengeId, challenge.token, challenge.walletAddress, challenge.issuedAt, challenge.expiresAt);
      const response = await verifyHandler.fetch(request('POST', payload));
      assert.equal(response.status, 503);
      assert.equal((await response.json()).error, 'challenge_service_unavailable');
    }
  } finally {
    if (previous === undefined) delete process.env.BOSS_CHALLENGE_SECRET;
    else process.env.BOSS_CHALLENGE_SECRET = previous;
  }
});

test('verification endpoint rejects client-supplied outcome fields', async () => {
  const previous = process.env.BOSS_CHALLENGE_SECRET;
  try {
    setSecret();
    useMemoryChallengeStore();
    const challenge = await issueGiantBarbellChallenge(SECRET, account.address);
    await persistIssuedChallenge(challenge.challengeId, challenge.token, challenge.walletAddress, challenge.issuedAt, challenge.expiresAt);
    const walletSignature = await account.signMessage({ message: getWalletChallengeMessage(challenge.token) });
    const invalidReplay = {
      version: BOSS_ENCOUNTER_REPLAY_VERSION,
      challenge: GIANT_BARBELL_CHALLENGE,
      frames: [{ move: 0, jump: false, fire: false }],
      outcome: { won: true },
    };
    const response = await verifyHandler.fetch(request('POST', {
      challengeToken: challenge.token,
      walletSignature,
      replay: invalidReplay,
    }));
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, 'invalid_replay');
  } finally {
    if (previous === undefined) delete process.env.BOSS_CHALLENGE_SECRET;
    else process.env.BOSS_CHALLENGE_SECRET = previous;
  }
});


test('verified leaderboard is read-only and validates limits', async () => {
  useMemoryChallengeStore();
  const response = await leaderboardHandler.fetch(new Request('https://food-legends.example/api/boss-leaderboard?limit=5'));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'public, s-maxage=15, stale-while-revalidate=60');
  assert.deepEqual((await response.json()).entries, []);
  assert.equal((await leaderboardHandler.fetch(new Request('https://food-legends.example/api/boss-leaderboard', { method: 'POST' }))).status, 405);
  assert.equal((await leaderboardHandler.fetch(new Request('https://food-legends.example/api/boss-leaderboard?limit=0'))).status, 400);
  assert.equal((await leaderboardHandler.fetch(new Request('https://food-legends.example/api/boss-leaderboard?limit=abc'))).status, 400);
});
