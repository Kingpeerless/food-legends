export const CLAIM_ELIGIBILITY_PROOF_MAX_AGE_SECONDS = 5 * 60;

export function getClaimEligibilityProofMessage(walletAddress: string, issuedAt: number): string {
  return [
    'FOOD LEGENDS - RECOVER VERIFIED RUN',
    '',
    'Sign this message to prove wallet ownership and find your Flawless Fighter eligibility.',
    'This is an off-chain signature and does not authorize a transaction.',
    '',
    `Wallet: ${walletAddress.toLowerCase()}`,
    `Issued at: ${issuedAt}`,
  ].join('\n');
}

export function toHexUtf8(value: string): `0x${string}` {
  return `0x${Array.from(new TextEncoder().encode(value), byte => byte.toString(16).padStart(2, '0')).join('')}`;
}
