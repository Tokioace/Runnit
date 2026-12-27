// Identifies a single in-memory navigation choice. Never a login token,
// persisted row identifier, race submission key or authorization decision.
export function navigationTicket():string|undefined {
  try {
    const source=globalThis.crypto;
    if (!source) return;
    if (typeof source.randomUUID==='function') return source.randomUUID();
    // Older WebViews can expose Web Crypto without randomUUID.
    const bytes=source.getRandomValues(new Uint8Array(16));
    return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  } catch {
    return;
  }
}
