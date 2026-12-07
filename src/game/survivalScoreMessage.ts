export interface SurvivalScoreSubmission {
    runId: string;
    walletAddress: string;
    score: number;
    duration: number;
    wave: number;
    enemiesDefeated: number;
    signedAt: number;
}

export function getSurvivalScoreMessage(value: SurvivalScoreSubmission): string {
    return [
        'FOOD LEGENDS SURVIVAL SCORE',
        'Version: 1',
        `Run: ${value.runId}`,
        `Wallet: ${value.walletAddress.toLowerCase()}`,
        `Score: ${value.score}`,
        `Duration: ${value.duration}`,
        `Wave: ${value.wave}`,
        `Enemies defeated: ${value.enemiesDefeated}`,
        `Signed at: ${value.signedAt}`,
        'This signature submits a self-reported Survival score. It does not authorize a transaction.',
    ].join('\n');
}
