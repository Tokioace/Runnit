// Fixed for this document. Entering and leaving always navigate a whole page.
// No query param, personal account ID or outgoing request can switch providers.
export const cityMode=import.meta.env?.MODE==='street' && typeof window!=='undefined' && /^\/city(?:\/|$)/.test(window.location.pathname)
