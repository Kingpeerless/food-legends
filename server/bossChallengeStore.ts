declare const process: { env: Record<string, string | undefined> };
import { neon } from '@neondatabase/serverless';
export type ChallengeClaimResult = { claimed: true; attempts: number } | { claimed: false; reason: 'not_found' | 'expired' | 'consumed' | 'busy' | 'attempt_limit' | 'locked' };
export interface ChallengeStoreAdapter {
  persistIssuedChallenge(id: string, token: string, walletAddress: string, issuedAt: number, expiresAt: number): Promise<void>;
  claimChallenge(id: string, token: string, walletAddress: string): Promise<ChallengeClaimResult>;
  finishChallenge(id: string, succeeded: boolean): Promise<boolean>;
}
let testAdapter: ChallengeStoreAdapter | null = null;
export function setChallengeStoreAdapterForTests(adapter: ChallengeStoreAdapter | null): void { testAdapter = adapter; }
function getSql() {
  const url = process.env.FOOD_LEGENDS_DATABASE_URL;
  if (typeof url !== 'string' || !url.startsWith('postgresql://')) throw new Error('FOOD_LEGENDS_DATABASE_URL is not configured');
  return neon(url);
}
async function hashToken(token: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}
export async function persistIssuedChallenge(id: string, token: string, walletAddress: string, issuedAt: number, expiresAt: number): Promise<void> {
  if (testAdapter) return testAdapter.persistIssuedChallenge(id, token, walletAddress, issuedAt, expiresAt);
  const sql = getSql();
  await sql.query('INSERT INTO public.boss_challenges (challenge_id, token_hash, wallet_address, issued_at, expires_at) VALUES ($1::uuid, $2, $3, to_timestamp($4), to_timestamp($5))', [id, await hashToken(token), walletAddress, issuedAt, expiresAt]);
  try { await sql.query("DELETE FROM public.boss_challenges WHERE expires_at < now() - interval '24 hours'"); } catch { /* best-effort cleanup */ }
}
export async function claimChallenge(id: string, token: string, walletAddress: string): Promise<ChallengeClaimResult> {
  if (testAdapter) return testAdapter.claimChallenge(id, token, walletAddress);
  const sql = getSql(); const hash = await hashToken(token);
  const claimed = await sql.query("UPDATE public.boss_challenges SET status='processing', attempts=attempts+1, processing_until=now()+interval '45 seconds' WHERE challenge_id=$1::uuid AND token_hash=$2 AND wallet_address=$3 AND expires_at>now() AND attempts<5 AND (status='issued' OR (status='processing' AND processing_until<now())) RETURNING attempts", [id, hash, walletAddress]) as Array<{attempts:number}>;
  if (claimed.length) return {claimed:true, attempts:Number(claimed[0].attempts)};
  const rows = await sql.query('SELECT status, expires_at, attempts FROM public.boss_challenges WHERE challenge_id=$1::uuid AND token_hash=$2 AND wallet_address=$3 LIMIT 1', [id, hash, walletAddress]) as Array<{status:string;expires_at:string;attempts:number}>;
  if (!rows.length) return {claimed:false,reason:'not_found'};
  const row=rows[0];
  if (new Date(row.expires_at).getTime()<=Date.now()) return {claimed:false,reason:'expired'};
  if (Number(row.attempts)>=5 || row.status==='locked') return {claimed:false,reason:'attempt_limit'};
  if (row.status==='consumed') return {claimed:false,reason:'consumed'};
  if (row.status==='processing') return {claimed:false,reason:'busy'};
  return {claimed:false,reason:'locked'};
}
export async function finishChallenge(id:string,succeeded:boolean):Promise<boolean> {
  if (testAdapter) return testAdapter.finishChallenge(id, succeeded);
  const sql=getSql();
  const rows=await sql.query("UPDATE public.boss_challenges SET status=CASE WHEN $2 AND expires_at>now() THEN 'consumed' WHEN attempts>=5 THEN 'locked' ELSE 'issued' END, consumed_at=CASE WHEN $2 AND expires_at>now() THEN now() ELSE NULL END, processing_until=NULL WHERE challenge_id=$1::uuid AND status='processing' RETURNING challenge_id",[id,succeeded]) as Array<{challenge_id:string}>;
  return rows.length>0;
}
