// Simulate a beta server before the inbox RPC is installed. Only the exact
// authenticated contract gets the optional-feature fallback, never arbitrary POSTs.
import { isDeepStrictEqual } from 'node:util'

export const inboxRPC = '/rest/v1/rpc/rival_inbox'
export async function unavailableInbox(route, session, mode, errors, visibleIncoming) {
  const req = route.request()
  try {
    if (!session?.user?.id || !session.access_token || req.method()!=='POST' ||
        req.url()!=='https://runnit-preview.invalid'+inboxRPC ||
        req.headers().authorization!=='Bearer '+session.access_token) throw Error()
    const args = req.postDataJSON()
    const expected = {p_user_id:session.user.id,p_action:mode,p_peer_id:null,p_version:null,p_through:null}
    // The global bubble can request counts alongside the contacts list.
    // It may not fetch previews, message content or a read receipt here.
    if (mode==='list' && args.p_action==='summary') expected.p_action='summary'
    if ((mode==='list'||mode==='summary') && args.p_action==='activity') expected.p_action='activity'
    if (args.p_action==='seen' && mode==='list' && visibleIncoming) {
      const {peer,through} = await visibleIncoming(req.frame())
      Object.assign(expected,{p_action:'seen',p_peer_id:peer.id,p_version:peer.version,p_through:through})
    }
    if (!isDeepStrictEqual(args,expected)) throw Error()
  } catch {
    errors.push('Unexpected rival_inbox request for '+mode)
    return route.abort()
  }
  return route.fulfill({status:404,json:{code:'PGRST202',
    message:'Could not find the function public.rival_inbox(p_action, p_peer_id, p_through, p_user_id, p_version) in the schema cache'}})
}
