export interface FoodLegendsClaimAttestation {
    recipient: string;
    bossDefeated: boolean;
    noDamage: boolean;
    nonce: bigint;
    deadline: bigint;
}

const CLAIM_SELECTOR = '0x0e50242f';
const HAS_CLAIMED_SELECTOR = '0x73b2e80e';
const COLLECTIBLE_CLAIMED_TOPIC = '0x8ce656f1253ec17e522fe78b5eba2381dfd2d24705ffe2275209e5ef197e6b94';

function uintWord(value: bigint) {
    if (value < 0n || value >= 1n << 256n) throw new RangeError('Value is outside uint256');
    return value.toString(16).padStart(64, '0');
}

function addressWord(value: string) {
    if (!/^0x[0-9a-fA-F]{40}$/.test(value)) throw new TypeError('Invalid EVM address');
    return value.slice(2).toLowerCase().padStart(64, '0');
}

export function encodeHasClaimedCall(recipient: string) {
    return `${HAS_CLAIMED_SELECTOR}${addressWord(recipient)}` as `0x${string}`;
}

export function decodeHasClaimedResult(value: string) {
    if (!/^0x[0-9a-fA-F]{64,}$/.test(value) || value.length % 2 !== 0) throw new TypeError('Invalid hasClaimed result');
    return BigInt(`0x${value.slice(-64)}`) !== 0n;
}

export function encodeFoodLegendsClaim(attestation: FoodLegendsClaimAttestation, signature: string) {
    if (!/^0x[0-9a-fA-F]+$/.test(signature) || (signature.length - 2) % 2 !== 0) throw new TypeError('Invalid claim signature');
    const signatureData = signature.slice(2).toLowerCase();
    const signatureBytes = BigInt(signatureData.length / 2);
    const paddedSignature = signatureData.padEnd(Math.ceil(signatureData.length / 64) * 64, '0');
    const tupleAndOffset = [
        addressWord(attestation.recipient),
        uintWord(attestation.bossDefeated ? 1n : 0n),
        uintWord(attestation.noDamage ? 1n : 0n),
        uintWord(attestation.nonce),
        uintWord(attestation.deadline),
        uintWord(192n),
    ].join('');
    return `${CLAIM_SELECTOR}${tupleAndOffset}${uintWord(signatureBytes)}${paddedSignature}` as `0x${string}`;
}

export function getCollectibleClaimedTokenId(receipt: unknown, contractAddress: string, recipient: string): string | null {
    if (!receipt || typeof receipt !== 'object' || !Array.isArray((receipt as { logs?: unknown }).logs)) return null;
    const logs = (receipt as { logs: unknown[] }).logs;
    const expectedRecipient = recipient.slice(2).toLowerCase().padStart(64, '0');
    for (const candidate of logs) {
        if (!candidate || typeof candidate !== 'object') continue;
        const log = candidate as { address?: unknown; data?: unknown; topics?: unknown };
        if (typeof log.address !== 'string' || log.address.toLowerCase() !== contractAddress.toLowerCase()) continue;
        if (typeof log.data !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(log.data) || !Array.isArray(log.topics)) continue;
        const topics = log.topics;
        if (topics.length < 3 || typeof topics[0] !== 'string' || topics[0].toLowerCase() !== COLLECTIBLE_CLAIMED_TOPIC
            || typeof topics[1] !== 'string' || topics[1].slice(-64).toLowerCase() !== expectedRecipient
            || typeof topics[2] !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(topics[2])) continue;
        return BigInt(topics[2]).toString(10);
    }
    return null;
}
