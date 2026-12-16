// Only the disposable upgrade candidate gets this check. Keep 951's pinned
// transport intact so the old client is never credited with a new capability.
import { assertOfflineAccount as assertTransport, offlineFetch as respond } from './ios-offline-account.ts';

let incompatible=false;
let fullBoard=false;
let consentReads=0;
export function hasFullBoard():boolean {return fullBoard;}
export function rankingConsentReads():number {return consentReads;}
const failure=()=>new Error('Missing sprint capability on candidate data request');

export function assertOfflineAccount():void {
  if(incompatible)throw failure();
  assertTransport();
}

export const offlineFetch:typeof fetch=async (input,init)=>{
  let request:Request;
  try {
    request=new Request(input,init);
    if(new URL(request.url).pathname.startsWith('/rest/v1/') &&
       request.headers.get('x-client-info')!=='runnit/sprint-60-v1')throw failure();
  } catch {
    // Do not lose evidence when PostgREST converts a rejected request
    // into a recoverable SDK error. Retain no request, token or location.
    incompatible=true;
    throw failure();
  }
  // The Home preview (three rows) cannot certify the full board. Only
  // record the successful request after the offline fixture validates it.
  const url=new URL(request.url);
  const ranking=request.method==='POST' && url.pathname==='/rest/v1/rpc/list_beta_runnit_records';
  const body=ranking ? await request.clone().json().catch(()=>null) : null;
  const response=await respond(request);
  if(response.ok && !request.signal.aborted){
    if(body?.p_limit===100 && body.p_metric==='times' && body.p_distance_m===60)fullBoard=true;
    // The pinned fixture checks the restored bearer, owner and exact projection.
    // Retain a count only so an earlier screen cannot certify a fresh read.
    if(request.method==='GET' && url.pathname==='/rest/v1/users' &&
       url.searchParams.get('select')==='id,leaderboard_opt_in')consentReads++;
  }
  return response;
};
