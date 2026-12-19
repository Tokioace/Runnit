import { createFinishRefresh } from '../lib/finishRefresh'
import { subscribeVisibleRefresh } from '../lib/visibleRefresh'
import { streetAuthPulse as pulse } from './sessionPulse'
import { cityMode } from './city/mode'
export class StreetError extends Error {
  status:number
  readonly publicMessage:string
  constructor(status:number,message:string) {super(message);this.status=status;this.publicMessage=message}
}
// A page stays bound to its initial runner. Never replace that runner
// underneath a live countdown, a recording or a pending save.
let owner: string | undefined
const lifetime = new AbortController()
// A dispatched finish belongs to the account, even if the course view
// unmounts. Retiring the account still cancels outstanding transfers.
export const sessionSignal = lifetime.signal
export const sessionEnded = () => lifetime.signal.aborted
export const sessionOwner = () => sessionEnded() ? undefined : owner
export function bindSession(id: string) {
  if (owner === undefined) owner = id
  else if (owner !== id) lifetime.abort()
}

// The map and the app both verify the cookie on the same wake event.
// Share only the pending request for this turn of the event loop. Never
// cache its answer or reuse a read across a page or account boundary.
type RunnerSession = {id:string;name:string}|null
let pendingSession:Promise<RunnerSession>|undefined
function separateSessionReads(){pendingSession=undefined}
export function readSession(){
  if(pendingSession)return pendingSession
  const read=api<RunnerSession>('session').then(current=>{
    bindSession(current?.id||'')
    if(sessionEnded())throw new StreetError(401,'Testsitzung unterbrochen.')
    return current
  })
  pendingSession=read
  const retire=()=>{if(pendingSession===read)separateSessionReads()}
  const turn=window.setTimeout(retire,0)
  const settled=()=>{clearTimeout(turn);retire()}
  void read.then(settled,settled)
  return read
}

export function observeSession(changed: () => void) {
  if (cityMode || sessionEnded()) return () => {}
  const checks = createFinishRefresh(async () => {
    if (owner === undefined || sessionEnded()) return
    await readSession()
  }, () => { /* An offline device is not proof of sign-out. */ })
  const check = () => { void checks.refresh(true) }
  const storage = (e: StorageEvent) => {
    if(e.key!==pulse)return
    separateSessionReads()
    check()
  }
  const hide = () => { if(document.visibilityState!=='visible')separateSessionReads() }
  const restore = (e: PageTransitionEvent) => { if (e.persisted) check() }
  const unsubscribe = subscribeVisibleRefresh(check, window, document)
  lifetime.signal.addEventListener('abort', changed)
  window.addEventListener('pagehide', separateSessionReads)
  document.addEventListener('visibilitychange',hide,true)
  window.addEventListener('storage', storage, true)
  window.addEventListener('pageshow', restore)
  return () => {
    lifetime.signal.removeEventListener('abort', changed)
    window.removeEventListener('pagehide', separateSessionReads)
    document.removeEventListener('visibilitychange',hide,true)
    window.removeEventListener('storage', storage, true)
    window.removeEventListener('pageshow', restore)
    unsubscribe()
    checks.close()
  }
}

export async function api<T = any>(action: string, data: object = {}, signal?: AbortSignal): Promise<T> {
  if (cityMode) {
    const {localRead}=await import('./city/data')
    signal?.throwIfAborted()
    return localRead(action,data) as T
  }
  if (sessionEnded()) throw new StreetError(401,'Testsitzung unterbrochen.')
  const request = new AbortController()
  const cancel = () => request.abort()
  if (signal?.aborted) cancel()
  signal?.addEventListener('abort', cancel)
  const timeout = setTimeout(cancel, 15000)
  try {
    const response = await fetch('/api/street', {
      method:'POST', headers:{'Content-Type':'application/json','X-Runner': owner || 'guest'},
      credentials:'same-origin', body: JSON.stringify({action,data}), signal:request.signal
    })
    const body = await response.json().catch(()=>{throw new StreetError(response.status,'Testserver nicht erreichbar. Öffne den Freigabelink erneut.')})
    if (response.status === 401 && owner) lifetime.abort()
    if (sessionEnded()) throw new StreetError(401,'Testsitzung unterbrochen.')
    if (!response.ok) throw new StreetError(response.status, response.status===401 ? 'Deine Testsitzung ist abgelaufen. Melde dich erneut an.' : body.error || 'Anfrage fehlgeschlagen')
    if (action === 'login' || action === 'register' || action === 'logout') {
      separateSessionReads()
      // Only a wake-up signal. Other tabs verify their own HttpOnly session.
      try { localStorage.setItem(pulse, String(Date.now())) } catch { /* Recheck on resume. */ }
    }
    return body
  } catch(error) {
    if(signal?.aborted || error instanceof StreetError)throw error
    throw new StreetError(503,request.signal.aborted?'Zeitüberschreitung. Bitte erneut versuchen.':'Verbindung zum Testserver prüfen.')
  } finally { clearTimeout(timeout); signal?.removeEventListener('abort',cancel) }
}
