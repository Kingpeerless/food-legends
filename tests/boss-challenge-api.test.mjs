import test from 'node:test';
import assert from 'node:assert/strict';
import { privateKeyToAccount } from 'viem/accounts';
import issueHandler from '../api/boss-challenge.ts';
import verifyHandler from '../api/boss-challenge-verify.ts';
import leaderboardHandler from '../api/boss-leaderboard.ts';
import { setChallengeStoreAdapterForTests, persistIssuedChallenge } from '../server/bossChallengeStore.ts';
import {
  GIANT_BARBELL_CHALLENGE_TTL_SECONDS,
  getWalletChallengeMessage,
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

function useMemoryChallengeStore() {
  const rows = new Map();
  setChallengeStoreAdapterForTests({
    async persistIssuedChallenge(id, token, walletAddress, issuedAt, expiresAt) {
      rows.set(id, { token, walletAddress, issuedAt, expiresAt, status: 'issued', attempts: 0 });
    },
    async claimChallenge(id, token, walletAddress) {
      const row = rows.get(id);
      if (!row || row.token !== token || row.walletAddress !== wal¶»§q«^