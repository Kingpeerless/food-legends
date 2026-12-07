export interface SurvivalWalletProvider {
    request(args: { method: string; params?: unknown[] | object }): Promise<unknown>;
}

export interface ActiveWalletSession {
    provider: SurvivalWalletProvider;
    address: string;
    chainId: string;
}

let activeWallet: ActiveWalletSession | null = null;

export function setActiveWalletSession(session: ActiveWalletSession | null): void {
    activeWallet = session;
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('food-legends:wallet-session-changed', { detail: session }));
    }
}

export function getActiveWalletSession(): ActiveWalletSession | null {
    return activeWallet;
}
