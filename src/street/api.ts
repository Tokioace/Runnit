import { cityMode } from './city/mode'
export class StreetError extends Error {
  status:number
  constructor(status:number,message:string) {super(message);this.status=status}
}
let owner = ''
export function bindSession(id: string) { owner = id }
export async function api<T = any>(action: string, data: object = {}, signal?: AbortSignal): Promise<T> {
  if (cityMode) {
    const {localRead}=await import('./city/data')
    signal?.throwIfAborted()
    return localRead(action,data) as T
  }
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
    if (!response.ok) throw new StreetError(response.status, response.status===401 ? 'Deine Testsitzung ist abgelaufen. Melde dich erneut an.' : body.error || 'Anfrage fehlgeschlagen')
    return body
  } catch(error) {
    if(signal?.aborted || error instanceof StreetError)throw error
    throw new StreetError(503,request.signal.aborted?'Zeitüberschreitung. Bitte erneut versuchen.':'Verbindung zum Testserver prüfen.')
  } finally { clearTimeout(timeout); signal?.removeEventListener('abort',cancel) }
}
