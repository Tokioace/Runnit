// Only the disposable upgrade candidate gets this check. Keep 951's pinned
// transport intact so the old client is never credited with a new capability.
import { assertOfflineAccount as assertTransport, offlineFetch as respond } from './ios-offline-account.ts';

let incompatible=false;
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
  return respond(request);
};
