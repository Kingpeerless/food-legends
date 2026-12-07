import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeFunctionData, toEventSelector } from 'viem';
import {
  decodeHasClaimedResult,
  encodeFoodLegendsClaim,
  encodeHasClaimedCall,
  getCollectibleClaimedTokenId,
} from '../src/game/foodLegendsClaimAbi.ts';

const recipient = '0x0000000000000000000000000000000000000001';
const contract = '0x0000000000000000000000000000000000000196';
const signature = `0x${'ab'.repeat(65)}`;
const abi = [
  { type: 'function', name: 'claim', stateMutability: 'nonpayable', inputs: [
    { name: 'attestation', type: 'tuple', components: [
      { name: 'recipient', type: 'address' },
      { name: 'bossDefeated', type: 'bool' },
      { name: 'noDamage', type: 'bool' },
      { name: 'nonce', type: 'uint256' },
      { name: 'deadline', type: 'uint256' },
    ] },
    { name: 'signature', type: 'bytes' },
  ], outputs: [{ name: 'tokenId', type: 'uint256' }] },
  { type: 'function', name: 'hasClaimed', stateMutability: 'view', inputs: [{ name: 'account', type: 'address' }], outputs: [{ name: '', type: 'bool' }] },
];

test('claim calldata equals viem ABI encoding for Solidity claim(Attestation,bytes)', () => {
  const attestation = { recipient, bossDefeated: true, noDamage: true, nonce: 123n, deadline: 1_900_000_300n };
  const actual = encodeFoodLegendsClaim(attestation, signature);
  const expected = encodeFunctionData({ abi, functionName: 'claim', args: [attestation, signature] });
  assert.equal(actual, expected);
  assert.equal(actual.slice(0, 10), '0x0e50242f');
});

test('hasClaimed calldata and result match the contract ABI', () => {
  const expected = encodeFunctionData({ abi, functionName: 'hasClaimed', args: [recipient] });
  assert.equal(encodeHasClaimedCall(recipient), expected);
  assert.equal(decodeHasClaimedResult(`0x${'0'.repeat(63)}1`), true);
  assert.equal(decodeHasClaimedResult(`0x${'0'.repeat(64)}`), false);
  assert.throws(() => decodeHasClaimedResult('0x12'));
});

test('mint event parser checks emitting contract and recipient before returning token ID', () => {
  const topic = toEventSelector('CollectibleClaimed(address,uint256,uint256)');
  const receipt = { logs: [{
    address: contract,
    topics: [topic, `0x${recipient.slice(2).padStart(64, '0')}`, `0x${'0'.repeat(63)}7`],
    data: `0x${'0'.repeat(64)}`,
  }] };
  assert.equal(getCollectibleClaimedTokenId(receipt, contract, recipient), '7');
  assert.equal(getCollectibleClaimedTokenId(receipt, recipient, recipient), null);
  assert.equal(getCollectibleClaimedTokenId(receipt, contract, '0x0000000000000000000000000000000000000002'), null);
});
