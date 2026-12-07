import { useCallback, useEffect, useRef, useState } from 'react';
import { getActiveWalletSession, type ActiveWalletSession } from '../game/walletSession.ts';
import {
    decodeHasClaimedResult,
    encodeFoodLegendsClaim,
    encodeHasClaimedCall,
    getCollectibleClaimedTokenId,
} from '../game/foodLegendsClaimAbi.ts';
import { achievementDefinitions, type AchievementId } from '../state/achievements.ts';
import { useStore } from '../state/store.ts';
import { getClaimEligibilityProofMessage, toHexUtf8 } from '../game/claimEligibilityProof.ts';

const X_LAYER_CHAIN_ID = 196n;
const achievementIcons: Record<AchievementId, string> = {
    firstVictory: '⚔',
    chapterChampion: '🏆',
    hardHitter: '🥊',
    flawlessFighter: '🛡',
    foodLegend: '👑',
};

interface CollectiblesGalleryProps {
    open: boolean;
    onClose: () => void;
}
interface ServerVerifiedRun {
    challengeId: string;
    walletAddress: string;
    eligible: boolean;
}
interface ClaimAttestation {
    recipient: `0x${string}`;
    bossDefeated: true;
    noDamage: true;
    nonce: string;
    deadline: number;
}
interface PreparedClaim {
    attestation: ClaimAttestation;
    signature: `0x${string}`;
}
function isXLayer(session: ActiveWalletSession | null) {
    if (!session?.chainId) return false;
    try { return BigInt(session.chainId) === X_LAYER_CHAIN_ID; }
    catch { return false; }
}

function walletError(error: unknown) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 4001) {
        return 'Wallet request rejected. Your verified eligibility is unchanged; you can retry.';
    }
    return error instanceof Error ? error.message : 'Wallet request failed. Please try again.';
}

function receiptSucceeded(status: unknown) {
    if (status === 1) return true;
    if (status === 0) return false;
    if (typeof status !== 'string' || !/^0x[0-9a-fA-F]+$/.test(status)) return null;
    try {
        const value = BigInt(status);
        return value === 1n ? true : value === 0n ? false : null;
    } catch { return null; }
}

export default function CollectiblesGallery({ open, onClose }: CollectiblesGalleryProps) {
    const achievementProgress = useStore((state) => state.achievementProgress);
    const dialog = useRef<HTMLDialogElement>(null);
    const busyRef = useRef(false);
    const [wallet, setWallet] = useState<ActiveWalletSession | null>(() => getActiveWalletSession());
    const [run, setRun] = useState<ServerVerifiedRun | null>(null);
    const [deployment, setDeployment] = useState<{ state: 'checking' | 'available' | 'unavailable'; address?: `0x${string}` }>({ state: 'checking' });
    const [claimed, setClaimed] = useState<boolean | null>(null);
    const [claimBusy, setClaimBusy] = useState(false);
    const [recoveryBusy, setRecoveryBusy] = useState(false);
    const [prepared, setPrepared] = useState<PreparedClaim | null>(null);
    const [transactionHash, setTransactionHash] = useState('');
    const [transactionPending, setTransactionPending] = useState(false);
    const [transactionFailed, setTransactionFailed] = useState(false);
    const [receiptConfirmed, setReceiptConfirmed] = useState(false);
    const [tokenId, setTokenId] = useState<string | null>(null);
    const [message, setMessage] = useState('');
    const earned = new Set(achievementProgress.earned);
    const ids = Object.keys(achievementDefinitions) as AchievementId[];
    const unlockedCount = ids.filter((id) => earned.has(id)).length;
    const connectedAddress = wallet?.address.toLowerCase() ?? '';
    const runWalletMatches = Boolean(run && connectedAddress && run.walletAddress.toLowerCase() === connectedAddress);
    const onXLayer = isXLayer(wallet);

    useEffect(() => {
        const element = dialog.current;
        if (!element) return;
        if (open && !element.open) element.showModal();
        else if (!open && element.open) element.close();
    }, [open]);

    useEffect(() => {
        const onWalletChanged = (event: Event) => {
            const detail = (event as CustomEvent<ActiveWalletSession | null>).detail;
            setWallet(detail ?? null);
            setRun((current) => current && current.walletAddress.toLowerCase() === detail?.address.toLowerCase() ? current : null);
            setPrepared(null);
            setClaimed(null);
            setMessage('');
        };
        const onChallengeStatus = (event: Event) => {
            const detail = (event as CustomEvent<Record<string, unknown>>).detail;
            if (detail?.status !== 'verified' || !detail.result || typeof detail.result !== 'object') return;
            const result = detail.result as Record<string, unknown>;
            if (result.verified !== true || typeof result.challengeId !== 'string' || typeof result.walletAddress !== 'string') return;
            setRun({
                challengeId: result.challengeId,
                walletAddress: result.walletAddress.toLowerCase(),
                eligible: result.flawlessFighterEligible === true
                    && result.bossDefeated === true
                    && result.noDamage === true
                    && result.challenge === 'giant-barbell-arcade-v1',
            });
            setPrepared(null);
            setTransactionHash('');
            setTransactionPending(false);
            setTransactionFailed(false);
            setReceiptConfirmed(false);
            setTokenId(null);
            setMessage('Server verification received. Claim eligibility is checked again by the server when you claim.');
        };
        window.addEventListener('food-legends:wallet-session-changed', onWalletChanged);
        window.addEventListener('food-legends:boss-challenge-status', onChallengeStatus);
        return () => {
            window.removeEventListener('food-legends:wallet-session-changed', onWalletChanged);
            window.removeEventListener('food-legends:boss-challenge-status', onChallengeStatus);
        };
    }, []);

    useEffect(() => {
        if (!open) return;
        let active = true;
        setDeployment({ state: 'checking' });
        void fetch('/api/food-legends-claim-status', { cache: 'no-store' })
            .then(async (response) => {
                const data = await response.json() as Record<string, unknown>;
                if (!active) return;
                if (response.ok && data.available === true && typeof data.contractAddress === 'string' && /^0x[0-9a-fA-F]{40}$/.test(data.contractAddress)) {
                    setDeployment({ state: 'available', address: data.contractAddress as `0x${string}` });
                } else setDeployment({ state: 'unavailable' });
            })
            .catch(() => { if (active) setDeployment({ state: 'unavailable' }); });
        return () => { active = false; };
    }, [open]);

    const refreshClaimed = useCallback(async () => {
        if (!wallet || !deployment.address || !onXLayer) return null;
        const data = encodeHasClaimedCall(wallet.address);
        const response = await wallet.provider.request({
            method: 'eth_call',
            params: [{ to: deployment.address, data }, 'latest'],
        });
        if (typeof response !== 'string') throw new Error('Could not read collectible claim status.');
        const value = decodeHasClaimedResult(response);
        setClaimed(value);
        return value;
    }, [wallet, deployment.address, onXLayer]);

    useEffect(() => {
        if (!open || deployment.state !== 'available' || !wallet || !onXLayer) {
            setClaimed(null);
            return;
        }
        let active = true;
        void refreshClaimed().catch(() => {
            if (active) setMessage('Could not read on-chain claim status. Check your wallet connection and try again.');
        });
        return () => { active = false; };
    }, [open, deployment.state, deployment.address, wallet, onXLayer, refreshClaimed]);

    const switchToXLayer = async () => {
        if (!wallet) return;
        setMessage('');
        try {
            try {
                await wallet.provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0xc4' }] });
            } catch (error) {
                if (!(error && typeof error === 'object' && 'code' in error && error.code === 4902)) throw error;
                await wallet.provider.request({ method: 'wallet_addEthereumChain', params: [{
                    chainId: '0xc4',
                    chainName: 'X Layer',
                    nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 },
                    rpcUrls: ['https://rpc.xlayer.tech'],
                    blockExplorerUrls: ['https://www.oklink.com/xlayer'],
                }] });
                await wallet.provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0xc4' }] });
            }
            const [accounts, chain] = await Promise.all([
                wallet.provider.request({ method: 'eth_accounts' }),
                wallet.provider.request({ method: 'eth_chainId' }),
            ]);
            if (!Array.isArray(accounts) || typeof accounts[0] !== 'string' || typeof chain !== 'string') throw new Error('Could not verify the active wallet network.');
            const updated = { ...wallet, address: accounts[0].toLowerCase(), chainId: chain };
            setWallet(updated);
            window.dispatchEvent(new CustomEvent('food-legends:wallet-session-changed', { detail: updated }));
        } catch (error) {
            setMessage(walletError(error));
        }
    };

    const recoverVerifiedRun = async () => {
        if (!wallet || recoveryBusy || run?.eligible && runWalletMatches) return;
        setRecoveryBusy(true);
        setMessage('');
        try {
            const issuedAt = Math.floor(Date.now() / 1000);
            const signature = await wallet.provider.request({
                method: 'personal_sign',
                params: [toHexUtf8(getClaimEligibilityProofMessage(wallet.address, issuedAt)), wallet.address],
            });
            if (typeof signature !== 'string' || !/^0x[0-9a-fA-F]{130}$/.test(signature)) {
                throw new Error('Wallet returned an invalid ownership signature.');
            }
            const accounts = await wallet.provider.request({ method: 'eth_accounts' });
            if (!Array.isArray(accounts) || typeof accounts[0] !== 'string'
                || accounts[0].toLowerCase() !== wallet.address.toLowerCase()) {
                throw new Error('Wallet account changed. Reconnect the original wallet and try again.');
            }
            const response = await fetch('/api/food-legends-claim-status', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                cache: 'no-store',
                body: JSON.stringify({ walletAddress: wallet.address, issuedAt, signature }),
            });
            const data = await response.json() as Record<string, unknown>;
            if (!response.ok) {
                throw new Error(response.status === 503
                    ? 'Verified-run recovery is unavailable. Try again later.'
                    : 'Wallet ownership could not be verified. No run was recovered.');
            }
            if (data.eligible === true && typeof data.challengeId === 'string'
                && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.challengeId)) {
                setRun({ challengeId: data.challengeId, walletAddress: wallet.address.toLowerCase(), eligible: true });
                setPrepared(null);
                setMessage('Eligible verified run recovered. On-chain claim status will be checked before claiming.');
            } else if (data.eligible === false) {
                setRun(null);
                setMessage('No eligible Flawless Fighter run was found for this wallet.');
            } else {
                throw new Error('The server returned an invalid eligibility response.');
            }
        } catch (error) {
            setMessage(walletError(error));
        } finally {
            setRecoveryBusy(false);
        }
    };

    const waitForReceipt = async (hash: string, session: ActiveWalletSession) => {
        for (let attempt = 0; attempt < 60; attempt += 1) {
            const [chain, rawReceipt] = await Promise.all([
                session.provider.request({ method: 'eth_chainId' }),
                session.provider.request({ method: 'eth_getTransactionReceipt', params: [hash] }),
            ]);
            if (typeof chain !== 'string' || BigInt(chain) !== X_LAYER_CHAIN_ID) {
                setMessage('The wallet switched networks. Return to X Layer, then check this transaction again. Minting is not confirmed yet.');
                return;
            }
            if (rawReceipt && typeof rawReceipt === 'object') {
                const receipt = rawReceipt as { status?: unknown; logs?: unknown };
                const succeeded = receiptSucceeded(receipt.status);
                if (succeeded === false) {
                    setTransactionFailed(true);
                    setTransactionPending(false);
                    setTransactionHash('');
                    setMessage('The claim transaction reverted. No mint was confirmed. You may retry the same unexpired attestation.');
                    try { await refreshClaimed(); } catch { /* The transaction status remains authoritative. */ }
                    return;
                }
                if (succeeded === true) {
                    const mintedId = deployment.address ? getCollectibleClaimedTokenId(receipt, deployment.address, session.address) : null;
                    setTokenId(mintedId);
                    setTransactionPending(false);
                    setTransactionFailed(false);
                    setReceiptConfirmed(true);
                    setPrepared(null);
                    try {
                        const isClaimed = await refreshClaimed();
                        setMessage(isClaimed
                            ? `Transaction confirmed. Flawless Fighter NFT minted${mintedId ? ` · token #${mintedId}` : ''}.`
                            : 'Transaction receipt succeeded, but the collectible status has not refreshed yet.');
                    } catch {
                        setMessage(`Transaction receipt confirmed${mintedId ? ` · token #${mintedId}` : ''}; on-chain claim status refresh failed.`);
                    }
                    return;
                }
            }
            await new Promise((resolve) => window.setTimeout(resolve, 2000));
        }
        setTransactionPending(true);
        setMessage('Transaction is still pending. No mint is shown as complete until a successful receipt is confirmed.');
    };

    const submitPreparedClaim = async (session: ActiveWalletSession, claim: PreparedClaim) => {
        if (!deployment.address || !isXLayer(session)) throw new Error('Switch the connected wallet to X Layer before claiming.');
        const [accounts, chain] = await Promise.all([
            session.provider.request({ method: 'eth_accounts' }),
            session.provider.request({ method: 'eth_chainId' }),
        ]);
        if (!Array.isArray(accounts) || typeof accounts[0] !== 'string'
            || accounts[0].toLowerCase() !== claim.attestation.recipient.toLowerCase()
            || typeof chain !== 'string' || BigInt(chain) !== X_LAYER_CHAIN_ID) {
            throw new Error('Wallet account or network changed. Reconnect the eligible wallet on X Layer.');
        }
        if (Math.floor(Date.now() / 1000) > claim.attestation.deadline) {
            setPrepared(null);
            throw new Error('This attestation expired. A new server attestation is needed; if reissuance is blocked, contact support.');
        }
        const calldata = encodeFoodLegendsClaim({
            recipient: claim.attestation.recipient,
            bossDefeated: claim.attestation.bossDefeated,
            noDamage: claim.attestation.noDamage,
            nonce: BigInt(claim.attestation.nonce),
            deadline: BigInt(claim.attestation.deadline),
        }, claim.signature);
        const sent = await session.provider.request({
            method: 'eth_sendTransaction',
            params: [{ from: claim.attestation.recipient, to: deployment.address, data: calldata }],
        });
        if (typeof sent !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(sent)) throw new Error('Wallet did not return a valid transaction hash.');
        setTransactionHash(sent);
        setTransactionPending(true);
        setTransactionFailed(false);
        setMessage(`Transaction submitted (${sent}). Waiting for an X Layer receipt…`);
        await waitForReceipt(sent, session);
    };

    const claim = async () => {
        if (!wallet || !run || !run.eligible || !runWalletMatches || !onXLayer || !deployment.address || busyRef.current) return;
        busyRef.current = true;
        setClaimBusy(true);
        setMessage('');
        setTransactionHash('');
        setTransactionPending(false);
        setTransactionFailed(false);
        setReceiptConfirmed(false);
        setTokenId(null);
        try {
            const alreadyClaimed = await refreshClaimed();
            if (alreadyClaimed) {
                setMessage('This wallet has already claimed its Food Legends collectible.');
                return;
            }
            let claimData = prepared;
            if (!claimData || Math.floor(Date.now() / 1000) > claimData.attestation.deadline) {
                setPrepared(null);
                const response = await fetch('/api/food-legends-claim-attestation', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    cache: 'no-store',
                    body: JSON.stringify({ walletAddress: wallet.address, challengeId: run.challengeId }),
                });
                const data = await response.json() as Record<string, unknown>;
                if (!response.ok) {
                    if (response.status === 503) throw new Error('NFT claim service is unavailable. No transaction was sent.');
                    if (response.status === 409) {
                        const onChainClaimed = await refreshClaimed().catch(() => false);
                        throw new Error(onChainClaimed
                            ? 'This wallet has already claimed its Food Legends collectible.'
                            : 'This verified run is not eligible or an attestation was already issued. No transaction was sent.');
                    }
                    throw new Error('The server could not verify NFT claim eligibility. No transaction was sent.');
                }
                if (!data.attestation || typeof data.attestation !== 'object' || typeof data.signature !== 'string') {
                    throw new Error('The server returned an invalid claim attestation. No transaction was sent.');
                }
                const attestation = data.attestation as Record<string, unknown>;
                if (typeof attestation.recipient !== 'string'
                    || attestation.recipient.toLowerCase() !== wallet.address.toLowerCase()
                    || attestation.bossDefeated !== true || attestation.noDamage !== true
                    || typeof attestation.nonce !== 'string' || !/^\d+$/.test(attestation.nonce)
                    || typeof attestation.deadline !== 'number' || !Number.isSafeInteger(attestation.deadline)
                    || !/^0x[0-9a-fA-F]{130}$/.test(data.signature)) {
                    throw new Error('The server returned an invalid claim attestation. No transaction was sent.');
                }
                claimData = {
                    attestation: {
                        recipient: attestation.recipient as `0x${string}`,
                        bossDefeated: true,
                        noDamage: true,
                        nonce: attestation.nonce,
                        deadline: attestation.deadline,
                    },
                    signature: data.signature as `0x${string}`,
                };
                setPrepared(claimData);
            }
            await submitPreparedClaim(wallet, claimData);
        } catch (error) {
            setMessage(walletError(error));
        } finally {
            busyRef.current = false;
            setClaimBusy(false);
        }
    };

    const retryReceiptCheck = async () => {
        if (!transactionHash || !wallet || !onXLayer || busyRef.current) return;
        busyRef.current = true;
        setClaimBusy(true);
        try { await waitForReceipt(transactionHash, wallet); }
        catch { setMessage('Could not check the transaction receipt. Try again while connected to X Layer.'); }
        finally { busyRef.current = false; setClaimBusy(false); }
    };

    const canClaim = deployment.state === 'available' && Boolean(wallet) && onXLayer
        && Boolean(run?.eligible && runWalletMatches) && claimed === false
        && !claimBusy && !transactionPending && !transactionHash;

    return (
        <dialog
            ref={dialog}
            className="collection-dialog"
            aria-labelledby="collection-title"
            onCancel={() => onClose()}
            onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
        >
            <header className="collection-header">
                <div>
                    <div className="eyebrow">★ &nbsp; JUNK FOOD WORLD HALL OF FAME</div>
                    <h2 id="collection-title">Food Legends</h2>
                    <p>Big wins. Legendary bites. How far have you made it?</p>
                </div>
                <button type="button" className="collection-close" onClick={onClose} aria-label="Close Food Legends gallery">×</button>
            </header>

            <div className="collection-progress">
                <div className="collection-progress-copy"><span>YOUR COLLECTION</span><strong>{unlockedCount} <i>/ {ids.length} unlocked</i></strong></div>
                <div className="collection-track" role="progressbar" aria-label="Achievements unlocked" aria-valuemin={0} aria-valuemax={ids.length} aria-valuenow={unlockedCount}>
                    <i style={{ transform: `scaleX(${unlockedCount / ids.length})` }} />
                </div>
            </div>

            <div className="collection-grid">
                {ids.map((id) => {
                    const item = achievementDefinitions[id];
                    const isEarned = earned.has(id);
                    return (
                        <article className={`collection-card${isEarned ? ' earned' : ' locked'}`} key={id}>
                            <div className="collection-medal" aria-hidden="true">{achievementIcons[id]}</div>
                            <div className="collection-card-copy">
                                <div className="collection-card-state">{isEarned ? '★ UNLOCKED' : '◆ LOCKED'}</div>
                                <h3>{item.name}</h3>
                                <p>{item.description}</p>
                            </div>
                            <span className="collection-check" aria-hidden="true">{isEarned ? '✓' : '•'}</span>
                        </article>
                    );
                })}
            </div>

            <section className="flawless-claim" aria-labelledby="flawless-claim-title">
                <div className="flawless-claim-heading">
                    <span aria-hidden="true">🛡</span>
                    <div><div className="collection-card-state">SERVER-VERIFIED NFT</div><h3 id="flawless-claim-title">Flawless Fighter</h3></div>
                    <strong className="flawless-claim-status" role="status">
                        {claimed === true ? 'CLAIMED' : transactionPending ? 'PENDING' : receiptConfirmed ? 'MINT CONFIRMED' : run?.eligible && runWalletMatches ? 'ELIGIBLE' : 'NOT ELIGIBLE'}
                    </strong>
                </div>
                {deployment.state === 'checking' && <p role="status">Checking collectible availability…</p>}
                {deployment.state === 'unavailable' && <p role="status">NFT claiming is unavailable: the collectible deployment or required server, database, RPC, and issuer configuration could not be verified. Gameplay and achievements remain free to play.</p>}
                {!wallet && <p>Wallet not connected (optional). Connect from the HUD to check eligibility and claim; core gameplay remains free to play.</p>}
                {wallet && !runWalletMatches && <button type="button" className="primary-btn flawless-claim-action" disabled={recoveryBusy} onClick={() => void recoverVerifiedRun()}>{recoveryBusy ? 'CHECKING ELIGIBILITY…' : 'RECOVER VERIFIED RUN'}</button>}
                {wallet && <p className="flawless-claim-wallet">Connected wallet: <code>{wallet.address}</code> · {onXLayer ? 'X Layer' : 'Wrong network'}</p>}
                {wallet && !onXLayer && deployment.state === 'available' && <button type="button" className="primary-btn flawless-claim-action" onClick={() => void switchToXLayer()}>SWITCH TO X LAYER</button>}
                {run && <p>Verified run wallet: <code>{run.walletAddress}</code> · Flawless Fighter {run.eligible ? 'verified' : 'not earned'}</p>}
                {run && !runWalletMatches && wallet && <p role="status">Connect the wallet used for this verified run to claim.</p>}
                {claimed === true && <p role="status">This wallet already has a Food Legends collectible.</p>}
                {claimed === null && wallet && onXLayer && deployment.state === 'available' && <p role="status">Checking on-chain claim status…</p>}
                {run?.eligible && runWalletMatches && claimed === false && deployment.state === 'available' && onXLayer && (
                    <button type="button" className="primary-btn flawless-claim-action" disabled={!canClaim} onClick={() => void claim()}>
                        {claimBusy ? 'CHECKING / WAITING…' : prepared ? 'RETRY NFT CLAIM' : 'CLAIM FLAWLESS FIGHTER'}
                    </button>
                )}
                {transactionHash && <p className="flawless-claim-hash">Transaction: <code>{transactionHash}</code></p>}
                {transactionPending && <button type="button" className="primary-btn flawless-claim-action" disabled={claimBusy || !onXLayer} onClick={() => void retryReceiptCheck()}>{claimBusy ? 'CHECKING…' : 'CHECK TRANSACTION'}</button>}
                {tokenId && <p className="flawless-claim-minted" role="status">Mint confirmed · token #{tokenId}</p>}
                {transactionFailed && <p role="status">The transaction failed. No mint was confirmed.{prepared ? ' You can retry the same unexpired server attestation.' : ' A replacement attestation may require support.'}</p>}
                {message && <p className="flawless-claim-message" role="status">{message}</p>}
            </section>
            <footer className="collection-footer">Keep playing to fill your shelf!</footer>
        </dialog>
    );
}
