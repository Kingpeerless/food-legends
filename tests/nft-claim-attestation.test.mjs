import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/food-legends-claim-attestation.ts';
import statusHandler from '../api/food-legends-claim-status.ts';
import { privateKeyToAccount } from 'viem/accounts';
import {
  buildFoodLegendsTypedData,
  createNftClaimAttestation,
  NFT_ATTESTATION_DOMAIN,
  NFT_ATTESTATION_TTL_SECONDS,
  setNftAttestationDependenciesForTests,
} from '../server/nftClaimAttestation.ts';
import {
  setNftClaimAttestationStoreForTests,
} from '../server/nftClaimAttestationStore.ts';
import { GIANT_BARBELL_CHALLENGE } from '../src/game/simulation/bossEncounter.ts';
import { GIANT_BARBELL_CONFIGURATION_ID } from '../server/bossChallenge.ts';
import { getClaimEligibilityProofMessage } from '../src/game/claimEligibilityProof.ts';

const contractAddress = '0x0000000000000000000000000000000000000196';
const recipient = '0x0000000000000000000000000000000000000001';
const otherWallet = '0x0000000000000000000000000000000000000002';
const challengeId = '3f000000-0000-4000-8000-000000000001';
const signerAddress = '0x0000000000000000000000000000000000000003';
const recoveryAccount = privateKeyToAccount(`0x${'00'.repeat(31)}01`);

function eligibleRun(overrides = {}) {
  return {
    challengeId,
    walletAddress: recipient,
    bossDefeated: true,
    noDamage: true,
    replayVersion: 1,
    challenge: GIANT_BARBELL_CHALLENGE,
    configurationId: GIANT_BARBELL_CONFIGURATION_ID,
    ...overrides,
  };
}

function mockDependencies(run = eligibleRun(), options = {}) {
  const issued = options.issued ?? new Map();
  const signed = [];
  let now = options.now ?? 1_900_000_000;
  const matches = (id, wallet) => run.challengeId === id
    && run.walletAddress === wallet
    && run.bossDefeated === true
    && run.noDamage === true
    && run.replayVersion === 1
    && run.challenge === GIANT_BARBELL_CHALLENGE
    && run.configurationId === GIANT_BARBELL_CONFIGURATION_ID;
  const deps = {
    contractAddress,
    async chainId() { return options.chainId ?? 196; },
    async issuer() { return options.contractIssuer ?? signerAddress; },
    async hasClaimed() { return options.hasClaimed ?? false; },
    async isEligible(id, wallet) { return matches(id, wallet); },
    async storeReady() { return options.storeReady ?? true; },
    async signer() {
      return {
        address: options.signerAddress ?? signerAddress,
        async signTypedData(attestation, address) {
          signed.push({ attestation, address });
          if (options.advanceClockOnSign) now += options.advanceClockOnSign;
          return `0x${'ab'.repeat(65)}`;
        },
      };
    },
    async issue(id, wallet, nonce, deadline, signature) {
      if (!matches(id, wallet)) return { status: 'ineligible' };
      const previous = issued.get(wallet);
      if (previous) {
        if (previous.id === id && previous.signature && previous.deadline > now) {
          return { status: 'existing', nonce: previous.nonce, deadline: previous.deadline, signature: previous.signature };
        }
        if (previous.deadline > now) return { status: 'duplicate' };
      }
      const result = { id, wallet, nonce, deadline, signature };
      issued.set(wallet, result);
      issued.set(id, result);
      return { status: 'issued', nonce, deadline, signature };
    },
    nowSeconds() { return now; },
  };
  return { deps, signed, issued, advance(seconds) { now += seconds; } };
}

function request(body, method = 'POST') {
  return new Request('https://food-legends.example/api/food-legends-claim-attestation', {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

test.afterEach(() => {
  setNftAttestationDependenciesForTests(null);
  setNftClaimAttestationStoreForTests(null);
});

test('EIP-712 domain, primary type and Attestation fields match the Solidity contract', () => {
  const value = {
    recipient,
    bossDefeated: true,
    noDamage: true,
    nonce: '42',
    deadline: 1_900_000_300,
  };
  const typed = buildFoodLegendsTypedData(value, contractAddress);
  assert.deepEqual(NFT_ATTESTATION_DOMAIN, { name: 'Food Legends', version: '1', chainId: 196 });
  assert.deepEqual(typed.domain, { ...NFT_ATTESTATION_DOMAIN, verifyingContract: contractAddress });
  assert.equal(typed.primaryType, 'Attestation');
  assert.deepEqual(typed.types.Attestation, [
    { name: 'recipient', type: 'address' },
    { name: 'bossDefeated', type: 'bool' },
    { name: 'noDamage', type: 'bool' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint256' },
  ]);
  assert.deepEqual(typed.message, { ...value, nonce: 42n, deadline: 1_900_000_300n });
});

test('eligible verified run gets only the contract attestation and signature', async () => {
  const { deps, signed, issued } = mockDependencies();
  const result = await createNftClaimAttestation({ walletAddress: recipient, challengeId }, deps);
  assert.deepEqual(Object.keys(result).sort(), ['attestation', 'signature']);
  assert.deepEqual(result.attestation, {
    recipient,
    bossDefeated: true,
    noDamage: true,
    nonce: result.attestation.nonce,
    deadline: 1_900_000_000 + NFT_ATTESTATION_TTL_SECONDS,
  });
  assert.match(result.signature, /^0x[0-9a-f]{130}$/);
  assert.equal(BigInt(result.attestation.nonce) > 0n, true);
  assert.equal(signed.length, 1);
  assert.equal(signed[0].address, contractAddress);
  assert.equal(issued.has(recipient), true);
});

test('damaged, failed, wrong-wallet, unsupported-version and wrong-config runs are ineligible', async () => {
  const cases = [
    eligibleRun({ noDamage: false }),
    eligibleRun({ bossDefeated: false }),
    eligibleRun({ walletAddress: otherWallet }),
    eligibleRun({ replayVersion: 2 }),
    eligibleRun({ challenge: 'another-challenge' }),
    eligibleRun({ configurationId: 'unapproved-config' }),
  ];
  for (const run of cases) {
    const { deps, signed, issued } = mockDependencies(run);
    const result = await createNftClaimAttestation({ walletAddress: recipient, challengeId }, deps);
    assert.equal(result, null);
    assert.equal(signed.length, 0, 'ineligible records are rejected before signing');
    assert.equal(issued.size, 0);
  }
});

test('retries return the exact persisted signed attestation', async () => {
  const issued = new Map();
  const { deps, signed } = mockDependencies(eligibleRun(), { issued });
  const first = await createNftClaimAttestation({ walletAddress: recipient, challengeId }, deps);
  const retry = await createNftClaimAttestation({ walletAddress: recipient, challengeId }, deps);
  assert.deepEqual(retry, first);
  assert.equal(signed.length, 2);
});

test('duplicate issuance for a distinct stored allocation is not reassigned', async () => {
  const issued = new Map([[recipient, {
    id: 'another-run',
    deadline: 1_900_000_300,
    signature: `0x${'cd'.repeat(65)}`,
  }]]);
  const { deps, signed } = mockDependencies(eligibleRun(), { issued });
  assert.equal(await createNftClaimAttestation({ walletAddress: recipient, challengeId }, deps), null);
  assert.equal(signed.length, 1);
});

test('concurrent requests produce at most one issuance', async () => {
  const issued = new Map();
  const first = mockDependencies(eligibleRun(), { issued });
  const second = mockDependencies(eligibleRun(), { issued });
  const results = await Promise.all([
    createNftClaimAttestation({ walletAddress: recipient, challengeId }, first.deps),
    createNftClaimAttestation({ walletAddress: recipient, challengeId }, second.deps),
  ]);
  assert.equal(results.filter(Boolean).length, 2);
  assert.deepEqual(results[0], results[1]);
  assert.equal(issued.size, 2);
});

test('expired signature is discarded before persistent issuance', async () => {
  const { deps, issued } = mockDependencies(eligibleRun(), { advanceClockOnSign: NFT_ATTESTATION_TTL_SECONDS + 1 });
  await assert.rejects(createNftClaimAttestation({ walletAddress: recipient, challengeId }, deps), /unavailable/);
  assert.equal(issued.size, 0);
});

test('expired persisted attestations can be replaced with a fresh short-lived signature', async () => {
  const issued = new Map();
  const { deps, advance } = mockDependencies(eligibleRun(), { issued });
  const first = await createNftClaimAttestation({ walletAddress: recipient, challengeId }, deps);
  advance(NFT_ATTESTATION_TTL_SECONDS + 1);
  const renewed = await createNftClaimAttestation({ walletAddress: recipient, challengeId }, deps);
  assert.notEqual(renewed.attestation.nonce, first.attestation.nonce);
  assert.ok(renewed.attestation.deadline > first.attestation.deadline);
});

test('chain and immutable issuer mismatches fail closed', async () => {
  for (const options of [{ chainId: 1 }, { contractIssuer: otherWallet }, { signerAddress: otherWallet }]) {
    const { deps, issued } = mockDependencies(eligibleRun(), options);
    await assert.rejects(createNftClaimAttestation({ walletAddress: recipient, challengeId }, deps), /unavailable/);
    assert.equal(issued.size, 0);
  }
});

test('missing issuance migration/store fails the deployment status closed', async () => {
  const { deps } = mockDependencies(eligibleRun(), { storeReady: false });
  setNftAttestationDependenciesForTests(deps);
  const response = await statusHandler.fetch(new Request('https://food-legends.example/api/food-legends-claim-status'));
  assert.deepEqual(await response.json(), { available: false });
});

async function recoveryRequest(walletAddress = recoveryAccount.address) {
  const issuedAt = Math.floor(Date.now() / 1000);
  const signature = await recoveryAccount.signMessage({ message: getClaimEligibilityProofMessage(walletAddress, issuedAt) });
  return new Request('https://food-legends.example/api/food-legends-claim-status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ walletAddress, issuedAt, signature }),
  });
}

function setRecoveryStore(lookup) {
  setNftClaimAttestationStoreForTests({
    async isEligible() { return true; },
    async findLatestEligibleRun(recipient) { return lookup(recipient); },
    async issueIfEligible() { return { status: 'ineligible' }; },
  });
}

test('page-reload recovery returns only the latest eligible run identifier for the signed wallet', async () => {
  setRecoveryStore(async (wallet) => wallet === recoveryAccount.address.toLowerCase()
    ? { challengeId }
    : null);
  const response = await statusHandler.fetch(await recoveryRequest());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store, max-age=0');
  assert.deepEqual(await response.json(), { eligible: true, challengeId });
});

test('recovery rejects a request for another wallet even with a valid different-wallet signature', async () => {
  setRecoveryStore(async () => ({ challengeId }));
  const response = await statusHandler.fetch(await recoveryRequest(recipient));
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: 'wallet_signature_mismatch' });
});

test('recovery returns no run for ineligible records', async () => {
  setRecoveryStore(async () => null);
  const response = await statusHandler.fetch(await recoveryRequest());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { eligible: false });
});

test('recovery fails closed when the verified-run database lookup is unavailable', async () => {
  setRecoveryStore(async () => { throw new Error('database unavailable'); });
  const response = await statusHandler.fetch(await recoveryRequest());
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: 'eligibility_service_unavailable' });
});

test('already-claimed wallets, malformed identifiers and client achievement flags are rejected', async () => {
  const { deps } = mockDependencies(eligibleRun(), { hasClaimed: true });
  assert.equal(await createNftClaimAttestation({ walletAddress: recipient, challengeId }, deps), null);
  assert.equal(await createNftClaimAttestation({ walletAddress: recipient, challengeId: 'bad' }, deps), null);
  assert.equal(await createNftClaimAttestation({ walletAddress: recipient, challengeId, noDamage: true }, deps), null);
});

test('API returns only attestation/signature and rejects client achievement flags', async () => {
  const { deps } = mockDependencies();
  setNftAttestationDependenciesForTests(deps);
  const response = await handler.fetch(request({ walletAddress: recipient, challengeId }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store, max-age=0');
  assert.deepEqual(Object.keys(await response.json()).sort(), ['attestation', 'signature']);
  const rejected = await handler.fetch(request({ walletAddress: recipient, challengeId, noDamage: true }));
  assert.equal(rejected.status, 400);
});

test('API rejects non-POST and responds generically to unconfigured service', async () => {
  assert.equal((await handler.fetch(request(undefined, 'GET'))).status, 405);
  setNftAttestationDependenciesForTests(null);
  const previous = {
    rpc: process.env.FOOD_LEGENDS_RPC_URL,
    address: process.env.FOOD_LEGENDS_COLLECTIBLE_ADDRESS,
    key: process.env.FOOD_LEGENDS_ISSUER_PRIVATE_KEY,
  };
  try {
    delete process.env.FOOD_LEGENDS_RPC_URL;
    delete process.env.FOOD_LEGENDS_COLLECTIBLE_ADDRESS;
    delete process.env.FOOD_LEGENDS_ISSUER_PRIVATE_KEY;
    const response = await handler.fetch(request({ walletAddress: recipient, challengeId }));
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, 'attestation_service_unavailable');
  } finally {
    if (previous.rpc === undefined) delete process.env.FOOD_LEGENDS_RPC_URL;
    else process.env.FOOD_LEGENDS_RPC_URL = previous.rpc;
    if (previous.address === undefined) delete process.env.FOOD_LEGENDS_COLLECTIBLE_ADDRESS;
    else process.env.FOOD_LEGENDS_COLLECTIBLE_ADDRESS = previous.address;
    if (previous.key === undefined) delete process.env.FOOD_LEGENDS_ISSUER_PRIVATE_KEY;
    else process.env.FOOD_LEGENDS_ISSUER_PRIVATE_KEY = previous.key;
  }
});

test('deployment status exposes the verified contract address but never issuer configuration', async () => {
  const { deps } = mockDependencies();
  setNftAttestationDependenciesForTests(deps);
  const response = await statusHandler.fetch(new Request('https://food-legends.example/api/food-legends-claim-status'));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { available: true, contractAddress });
  const wrongChain = mockDependencies(eligibleRun(), { chainId: 1 });
  setNftAttestationDependenciesForTests(wrongChain.deps);
  const unavailable = await statusHandler.fetch(new Request('https://food-legends.example/api/food-legends-claim-status'));
  assert.deepEqual(await unavailable.json(), { available: false });
});
