let owner = ''
export function bindSession(id: string) { owner = id }
export async function api<T = any>(action: string, data: object = {}, signal?: AbortSignal): Promise<T> {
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
    const body = await response.json()
    if (!response.ok) throw new Error(body.error || 'Anfrage fehlgeschlagen')
    return body
  } finally { clearTimeout(timeout); signal?.removeEventListener('abort',cancel) }
}
