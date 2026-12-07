declare const process: { env: Record<string, string | undefined> };
import { createPublicClient, getAddress, http, type Address } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { normalizeWalletAddress } from './bossChallenge.ts';
import {
  isNftClaimAttestationEligible,
  isNftClaimAttestationStoreReady,
  issueNftClaimAttestationIfEligible,
} from './nftClaimAttestationStore.ts';

export const NFT_ATTESTATION_TTL_SECONDS = 5 * 60;
export const NFT_ATTESTATION_DOMAIN = Object.freeze({ name: 'Food Legends', version: '1', chainId: 196 });

export interface FoodLegendsAttestation {
  recipient: Address;
  bossDefeated: true;
  noDamage: true;
  nonce: string;
  deadline: number;
}

export interface NftAttestationDependencies {
  contractAddress: Address;
  chainId(): Promise<number>;
  issuer(contractAddress: Address): Promise<Address>;
  hasClaimed(contractAddress: Address, recipient: Address): Promise<boolean>;
  isEligible(challengeId: string, recipient: string): Promise<boolean>;
  storeReady(): Promise<boolean>;
  signer(): Promise<{
    address: Address;
    signTypedData(attestation: FoodLegendsAttestation, contractAddress: Address): Promise<`0x${string}`>;
  }>;
  issue(challengeId: string, recipient: string, nonce: string, deadline: number, signature: `0x${string}`): Promise<{
    status: 'issued' | 'existing'; nonce: string; deadline: number; signature: `0x${string}`;
  } | { status: 'ineligible' | 'duplicate' }>;
  nowSeconds(): number;
}

export function buildFoodLegendsTypedData(attestation: FoodLegendsAttestation, verifyingContract: Address) {
  return {
    domain: { ...NFT_ATTESTATION_DOMAIN, verifyingContract },
    types: {
      Attestation: [
        { name: 'recipient', type: 'address' },
        { name: 'bossDefeated', type: 'bool' },
        { name: 'noDamage', type: 'bool' },
        { name: 'nonce', type: 'uint256' },
        { name: 'deadline', type: 'uint256' },
      ],
    },
    primaryType: 'Attestation' as const,
    message: {
      recipient: attestation.recipient,
      bossDefeated: attestation.bossDefeated,
      noDamage: attestation.noDamage,
      nonce: BigInt(attestation.nonce),
      deadline: BigInt(attestation.deadline),
    },
  };
}

const collectibleAbi = [
  { type: 'function', name: 'issuer', stateMutability: 'view', inputs: [], outputs: [{ type: 'address' }] },
  { type: 'function', name: 'hasClaimed', stateMutability: 'view', inputs: [{ name: '', type: 'address' }], outputs: [{ type: 'bool' }] },
] as const;

let testDependencies: NftAttestationDependencies | null = null;
export function setNftAttestationDependenciesForTests(dependencies: NftAttestationDependencies | null): void {
  testDependencies = dependencies;
}

export async function getNftClaimServiceStatus(dependencies = testDependencies ?? runtimeDependencies()) {
  if (await dependencies.chainId() !== 196) return { available: false as const };
  const [contractIssuer, signer, storeReady] = await Promise.all([
    dependencies.issuer(dependencies.contractAddress),
    dependencies.signer(),
    dependencies.storeReady(),
  ]);
  if (!storeReady || contractIssuer.toLowerCase() !== signer.address.toLowerCase()) return { available: false as const };
  return { available: true as const, contractAddress: dependencies.contractAddress };
}

function readEnvironment() {
  const rpcUrl = process.env.FOOD_LEGENDS_RPC_URL;
  const collectible = process.env.FOOD_LEGENDS_COLLECTIBLE_ADDRESS;
  const issuerPrivateKey = process.env.FOOD_LEGENDS_ISSUER_PRIVATE_KEY;
  const databaseUrl = process.env.FOOD_LEGENDS_DATABASE_URL;
  if (!rpcUrl || !collectible || !issuerPrivateKey || !/^0x[0-9a-fA-F]{64}$/.test(issuerPrivateKey)) {
    throw new Error('NFT attestation service is not configured');
  }
  if (!databaseUrl || !databaseUrl.startsWith('postgresql://')) throw new Error('NFT attestation database is not configured');
  return { rpcUrl, collectible: getAddress(collectible), issuerPrivateKey: issuerPrivateKey as `0x${string}` };
}

function runtimeDependencies(): NftAttestationDependencies {
  const config = readEnvironment();
  const contractAddress = config.collectible;
  const client = createPublicClient({ transport: http(config.rpcUrl) });
  let cachedSigner: ReturnType<typeof privateKeyToAccount> | null = null;
  return {
    contractAddress,
    chainId: () => client.getChainId(),
    issuer: async (address) => await client.readContract({ address, abi: collectibleAbi, functionName: 'issuer' }),
    hasClaimed: async (address, recipient) => await client.readContract({ address, abi: collectibleAbi, functionName: 'hasClaimed', args: [recipient] }),
    signer: async () => {
      cachedSigner ??= privateKeyToAccount(config.issuerPrivateKey);
      return {
        address: cachedSigner.address,
        signTypedData: async (attestation, verifyingContract) =>
          cachedSigner!.signTypedData(buildFoodLegendsTypedData(attestation, verifyingContract)),
      };
    },
    issue: issueNftClaimAttestationIfEligible,
    isEligible: isNftClaimAttestationEligible,
    storeReady: isNftClaimAttestationStoreReady,
    nowSeconds: () => Math.floor(Date.now() / 1000),
  };
}

function generateNonce(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(32));
  return BigInt(`0x${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`).toString(10);
}

export async function createNftClaimAttestation(
  input: unknown,
  dependencies = testDependencies ?? runtimeDependencies(),
): Promise<{ attestation: FoodLegendsAttestation; signature: `0x${string}` } | null> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const body = input as Record<string, unknown>;
  if (Object.keys(body).sort().join(',') !== 'challengeId,walletAddress'
    || typeof body.challengeId !== 'string'
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.challengeId)) return null;
  const normalized = normalizeWalletAddress(body.walletAddress);
  if (!normalized) return null;
  const recipient = getAddress(normalized);

  if (!await dependencies.isEligible(body.challengeId, normalized)) return null;

  const contractAddress = dependencies.contractAddress;
  const serviceStatus = await getNftClaimServiceStatus(dependencies);
  if (!serviceStatus.available) throw new Error('NFT attestation service unavailable');
  const signer = await dependencies.signer();
  if (await dependencies.hasClaimed(contractAddress, recipient)) return null;

  const deadline = dependencies.nowSeconds() + NFT_ATTESTATION_TTL_SECONDS;
  const attestation: FoodLegendsAttestation = {
    recipient,
    bossDefeated: true,
    noDamage: true,
    nonce: generateNonce(),
    deadline,
  };
  const signature = await signer.signTypedData(attestation, contractAddress);
  if (dependencies.nowSeconds() > deadline) throw new Error('NFT attestation service unavailable');

  const issuance = await dependencies.issue(body.challengeId, normalized, attestation.nonce, deadline, signature);
  if (issuance.status !== 'issued' && issuance.status !== 'existing') return null;
  if (issuance.deadline <= dependencies.nowSeconds()) throw new Error('NFT attestation service unavailable');
  return {
    attestation: { ...attestation, nonce: issuance.nonce, deadline: issuance.deadline },
    signature: issuance.signature,
  };
}
