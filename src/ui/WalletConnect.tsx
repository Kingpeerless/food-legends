import { useEffect, useRef, useState } from 'react';
import { setActiveWalletSession } from '../game/walletSession.ts';

const X_LAYER_CHAIN_ID = '0xc4'; // X Layer mainnet (196)
const X_LAYER = {
    chainId: X_LAYER_CHAIN_ID,
    chainName: 'X Layer',
    nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 },
    rpcUrls: ['https://rpc.xlayer.tech'],
    blockExplorerUrls: ['https://www.oklink.com/xlayer'],
};

interface Eip1193Provider {
    request(args: { method: string; params?: unknown[] | object }): Promise<unknown>;
    on?(event: string, listener: (...args: unknown[]) => void): void;
    removeListener?(event: string, listener: (...args: unknown[]) => void): void;
    isMetaMask?: boolean;
}
interface ProviderInfo { uuid: string; name: string; icon: string; rdns: string }
interface ProviderDetail { info: ProviderInfo; provider: Eip1193Provider }
interface EthereumWindow extends Window {
    ethereum?: Eip1193Provider & { providers?: Eip1193Provider[]; isMetaMask?: boolean };
}

function shortAddress(address: string) { return `${address.slice(0, 6)}…${address.slice(-4)}`; }
function normalizeChainId(value: unknown) {
    if (typeof value !== 'string' || !value) return '';
    try {
        const chain = BigInt(value);
        return chain >= 0n ? `0x${chain.toString(16)}` : '';
    } catch { return ''; }
}
function errorMessage(error: unknown) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 4001) return 'Wallet request was cancelled.';
    return error instanceof Error ? error.message : 'Wallet request failed. Please try again.';
}
function hexUtf8(value: string) {
    return `0x${Array.from(new TextEncoder().encode(value), byte => byte.toString(16).padStart(2, '0')).join('')}`;
}
function walletChallengeMessage(token: string) {
    return [
        'FOOD LEGENDS - GIANT BARBELL CHALLENGE',
        '',
        'Sign this message to prove ownership of the wallet for this challenge.',
        'This is an off-chain signature and does not authorize a transaction.',
        '',
        'Challenge token:',
        token,
    ].join('\n');
}

export default function WalletConnect() {
    const [providers, setProviders] = useState<ProviderDetail[]>([]);
    const [provider, setProvider] = useState<Eip1193Provider>();
    const [address, setAddress] = useState('');
    const [chainId, setChainId] = useState('');
    const [busy, setBusy] = useState(false);
    const [challengeBusy, setChallengeBusy] = useState(false);
    const [challengeMessage, setChallengeMessage] = useState('');
    const [signedChallenge, setSignedChallenge] = useState<Record<string, unknown> | null>(null);
    const [error, setError] = useState('');
    const manualWalletAction = useRef(false);
    useEffect(() => {
        setActiveWalletSession(provider && address
            ? { provider, address: address.toLowerCase(), chainId }
            : null);
    }, [provider, address, chainId]);

    useEffect(() => () => setActiveWalletSession(null), []);


    useEffect(() => {
        const found = new Map<string, ProviderDetail>();
        const inspected = new Set<Eip1193Provider>();
        let restored = false;
        let active = true;
        const register = (info: ProviderInfo, wallet: Eip1193Provider) => {
            found.set(info.uuid, { info, provider: wallet });
            setProviders([...found.values()]);
            if (inspected.has(wallet)) return;
            inspected.add(wallet);

            // eth_accounts is a passive permission check; it never prompts or
            // signs. Restore only providers that already authorize an account.
            void Promise.all([
                wallet.request({ method: 'eth_accounts' }),
                wallet.request({ method: 'eth_chainId' }),
            ]).then(([accounts, chain]) => {
                if (!active || restored || manualWalletAction.current) return;
                const account = Array.isArray(accounts) && typeof accounts[0] === 'string'
                    ? accounts[0]
                    : '';
                if (!account) return;
                restored = true;
                setProvider(wallet);
                setAddress(account);
                setChainId(normalizeChainId(chain));
            }).catch(() => {
                // A wallet may be locked or temporarily unavailable. Keep the
                // explicit Connect action available and do not infer a network.
            });
        };
        const accept = (event: Event) => {
            const detail = (event as CustomEvent<ProviderDetail>).detail;
            if (!detail?.provider || !detail.info?.uuid) return;
            register(detail.info, detail.provider);
        };
        window.addEventListener('eip6963:announceProvider', accept);
        window.dispatchEvent(new Event('eip6963:requestProvider'));
        const ethereum = (window as EthereumWindow).ethereum;
        if (ethereum) {
            const list = ethereum.providers?.length ? ethereum.providers : [ethereum];
            for (const item of list) {
                const name = item.isMetaMask ? 'MetaMask' : 'Browser wallet';
                register({ uuid: name, name, icon: '', rdns: '' }, item);
            }
        }
        return () => {
            active = false;
            window.removeEventListener('eip6963:announceProvider', accept);
        };
    }, []);

    useEffect(() => {
        if (!provider) return;
        const accountsChanged = (...args: unknown[]) => {
            const accounts = args[0];
            setAddress(Array.isArray(accounts) && typeof accounts[0] === 'string' ? accounts[0] : '');
            setChallengeMessage('');
            setSignedChallenge(null);
            setError('');
        };
        const chainChanged = (...args: unknown[]) => {
            setChainId(normalizeChainId(args[0]));
            setChallengeMessage('');
            setSignedChallenge(null);
        };
        provider.on?.('accountsChanged', accountsChanged);
        provider.on?.('chainChanged', chainChanged);
        return () => {
            provider.removeListener?.('accountsChanged', accountsChanged);
            provider.removeListener?.('chainChanged', chainChanged);
        };
    }, [provider]);

    useEffect(() => {
        const onChallengeStatus = (event: Event) => {
            const detail = (event as CustomEvent<Record<string, unknown>>).detail;
            if (typeof detail?.message === 'string') setChallengeMessage(detail.message);
            if (detail?.status === 'verified' || detail?.status === 'expired') setSignedChallenge(null);
        };
        window.addEventListener('food-legends:boss-challenge-status', onChallengeStatus);
        return () => window.removeEventListener('food-legends:boss-challenge-status', onChallengeStatus);
    }, []);

    const syncProvider = async (wallet: Eip1193Provider) => {
        const [accounts, chain] = await Promise.all([
            wallet.request({ method: 'eth_accounts' }),
            wallet.request({ method: 'eth_chainId' }),
        ]);
        setAddress(Array.isArray(accounts) && typeof accounts[0] === 'string' ? accounts[0] : '');
        setChainId(normalizeChainId(chain));
    };

    const connect = async (wallet: Eip1193Provider) => {
        manualWalletAction.current = true;
        setBusy(true); setError(''); setChallengeMessage(''); setSignedChallenge(null); setProvider(wallet); setAddress(''); setChainId('');
        try {
            const accounts = await wallet.request({ method: 'eth_requestAccounts' });
            if (!Array.isArray(accounts) || typeof accounts[0] !== 'string') throw new Error('No account was returned by the wallet.');
            setAddress(accounts[0]);
            const chain = await wallet.request({ method: 'eth_chainId' });
            setChainId(normalizeChainId(chain));
        } catch (reason) { setError(errorMessage(reason)); }
        finally { setBusy(false); }
    };

    const switchNetwork = async () => {
        if (!provider) return;
        setBusy(true); setError('');
        try {
            try {
                await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: X_LAYER_CHAIN_ID }] });
            } catch (reason) {
                if (!(reason && typeof reason === 'object' && 'code' in reason && reason.code === 4902)) throw reason;
                await provider.request({ method: 'wallet_addEthereumChain', params: [X_LAYER] });
                await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: X_LAYER_CHAIN_ID }] });
            }
            await syncProvider(provider);
        } catch (reason) { setError(errorMessage(reason)); }
        finally { setBusy(false); }
    };

    const issueWalletBoundChallenge = async () => {
        if (!provider || !address || chainId !== X_LAYER_CHAIN_ID || busy || challengeBusy) return;
        setChallengeBusy(true); setError(''); setChallengeMessage('');
        try {
            const response = await fetch('/api/boss-challenge', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                cache: 'no-store',
                body: JSON.stringify({ walletAddress: address }),
            });
            const challenge = await response.json() as Record<string, unknown>;
            if (!response.ok || typeof challenge.token !== 'string' || typeof challenge.challengeId !== 'string') {
                throw new Error(typeof challenge.error === 'string' ? challenge.error : 'Could not issue a boss challenge.');
            }

            const signature = await provider.request({
                method: 'personal_sign',
                params: [hexUtf8(walletChallengeMessage(challenge.token)), address],
            });
            if (typeof signature !== 'string' || !/^0x[0-9a-fA-F]{130}$/.test(signature)) {
                throw new Error('Wallet returned an invalid personal_sign signature.');
            }

            // Reject the result if the selected account or chain changed while
            // the signing prompt was open.
            const [accounts, currentChain] = await Promise.all([
                provider.request({ method: 'eth_accounts' }),
                provider.request({ method: 'eth_chainId' }),
            ]);
            const currentAddress = Array.isArray(accounts) && typeof accounts[0] === 'string' ? accounts[0] : '';
            if (currentAddress.toLowerCase() !== address.toLowerCase()
                || normalizeChainId(currentChain) !== X_LAYER_CHAIN_ID) {
                throw new Error('Wallet account or network changed. Please request a new challenge.');
            }

            const signed = {
                challengeId: challenge.challengeId,
                challengeToken: challenge.token,
                walletAddress: address.toLowerCase(),
                walletSignature: signature,
                expiresAt: challenge.expiresAt,
                replayVersion: challenge.replayVersion,
                configuration: challenge.configuration,
            };
            setSignedChallenge(signed);
            window.dispatchEvent(new CustomEvent('food-legends:boss-challenge-ready', { detail: signed }));
            setChallengeMessage('Challenge signed. Start the dedicated Giant Barbell run below. The signature is off-chain; no transaction was sent.');
        } catch (reason) { setError(errorMessage(reason)); }
        finally { setChallengeBusy(false); }
    };

    const startBossChallenge = () => {
        if (!signedChallenge || !onXLayer) return;
        window.dispatchEvent(new CustomEvent('food-legends:boss-challenge-start', { detail: signedChallenge }));
    };

    const disconnect = () => {
        manualWalletAction.current = true;
        setProvider(undefined); setAddress(''); setChainId(''); setError(''); setChallengeMessage(''); setSignedChallenge(null);
    };
    const onXLayer = chainId === X_LAYER_CHAIN_ID;
    const wrongNetwork = Boolean(address && chainId && !onXLayer);
    const unknownNetwork = Boolean(address && !chainId);

    return <div className="wallet-control">
        {!address ? <div className="wallet-connectors">
            <button className="wallet-btn" type="button" disabled={busy || providers.length === 0}
                onClick={() => providers.length === 1 ? void connect(providers[0].provider) : document.getElementById('wallet-options')?.toggleAttribute('data-open')}
                aria-label={providers.length ? 'Connect wallet' : 'No browser wallet detected'}>
                {busy ? 'CONNECTING…' : providers.length ? 'CONNECT WALLET' : 'NO WALLET'}
            </button>
            {providers.length > 1 && <div className="wallet-options" id="wallet-options">
                {providers.map(item => <button key={item.info.uuid} type="button" onClick={() => { document.getElementById('wallet-options')?.removeAttribute('data-open'); void connect(item.provider); }}>{item.info.name}</button>)}
            </div>}
        </div> : <>
            {!onXLayer && <button className="wallet-btn wallet-wrong-chain" type="button" onClick={() => void switchNetwork()} disabled={busy}>SWITCH TO X LAYER</button>}
            <button className="wallet-btn wallet-address" type="button" onClick={disconnect} title="Disconnect wallet">
                <i className={onXLayer ? 'wallet-dot' : 'wallet-dot off'} />{shortAddress(address)}{wrongNetwork ? ' · WRONG NETWORK' : unknownNetwork ? ' · NETWORK UNKNOWN' : ' · X LAYER'}
            </button>
            {onXLayer && !signedChallenge && <button className="wallet-btn" type="button" disabled={busy || challengeBusy}
                onClick={() => void issueWalletBoundChallenge()}>
                {challengeBusy ? 'PREPARING CHALLENGE…' : 'SIGN BOSS CHALLENGE'}
            </button>}
            {onXLayer && signedChallenge && <button className="wallet-btn" type="button" disabled={busy || challengeBusy}
                onClick={startBossChallenge}>
                START GIANT BARBELL CHALLENGE
            </button>}
            {challengeMessage && <span className="wallet-status" role="status">{challengeMessage}</span>}
        </>}
        {error && <span className="wallet-error" role="status">{error}</span>}
    </div>;
}
