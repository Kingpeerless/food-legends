import { issueGiantBarbellChallenge, getBossChallengeSecret } from '../server/bossChallenge.ts';
import { persistIssuedChallenge } from '../server/bossChallengeStore.ts';
const headers={'Cache-Control':'no-store, max-age=0','X-Content-Type-Options':'nosniff'};
export default { async fetch(request:Request):Promise<Response> {
  if(request.method!=='POST') return Response.json({error:'method_not_allowed'},{status:405,headers:{...headers,Allow:'POST'}});
  const secret=getBossChallengeSecret();
  if(!secret) return Response.json({error:'challenge_service_unavailable'},{status:503,headers});
  try {
    const challenge=await issueGiantBarbellChallenge(secret);
    await persistIssuedChallenge(challenge.challengeId,challenge.token,challenge.issuedAt,challenge.expiresAt);
    return Response.json(challenge,{status:201,headers});
  } catch { return Response.json({error:'challenge_service_unavailable'},{status:503,headers}); }
}};
