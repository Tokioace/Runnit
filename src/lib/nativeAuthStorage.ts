import {withRequestDeadline} from './requestDeadline.ts';

// Native session storage for the bundled iOS WebView only. No dependency in the
// browser bundle on a secure-storage plugin's insecure web fallback.
type Bridge = { nativePromise(plugin:string, method:string, options:Record<string,string>): Promise<unknown> };
type StorageLike = Pick<Storage,'length'|'key'|'removeItem'>;
const keyPattern = /^sb-[a-zA-Z0-9-]{1,100}-auth-token(?:-code-verifier|-user)?$/;
function checkKey(key:string) {
  if (!keyPattern.test(key)) throw new Error('Unsupported native auth storage key');
}
export function purgeLegacyNativeAuth(storage:StorageLike):void {
  // Storage.key(i) may change order after any removal. Snapshot only
  // matching names and never retrieve legacy session values.
  const legacy:string[]=[];
  for(let i=storage.length-1;i>=0;i--){
    try {
      const key=storage.key(i);
      if(key && keyPattern.test(key))legacy.push(key);
    } catch { /* Continue with the remaining names. */ }
  }
  for(const key of legacy){
    try{storage.removeItem(key);}catch{/* One blocked key must not stop the rest. */}
  }
}
export function createNativeAuthStorage(bridge:Bridge) {
  const invoke = async (method:string, options:Record<string,string>) => {
    // Auth holds its session lock while reading. Bound the read inside the
    // SDK, before the screen's 15 s deadline, so retry can take that lock.
    // A missing reply is never an empty vault. Do not race writes or deletes.
    const call = () => bridge.nativePromise('RunnitSessionVault',method,options);
    try { return await (method==='readSession' ? withRequestDeadline(call,8000) : call()); }
    catch { throw new Error('Native session storage unavailable'); }
  };
  return {
    async getItem(key:string):Promise<string|null>{
      checkKey(key);
      const result=await invoke('readSession',{key});
      if(!result||typeof result!=='object'||!('value' in result))throw new Error('Invalid native session response');
      const value=result.value;
      if(value===null)return null;
      if(typeof value==='string'&&new TextEncoder().encode(value).byteLength<=262144)return value;
      throw new Error('Invalid native session response');
    },
    async setItem(key:string,value:string):Promise<void>{
      checkKey(key);
      if(typeof value!=='string'||new TextEncoder().encode(value).byteLength>262144)throw new Error('Invalid native session value');
      await invoke('writeSession',{key,value});
    },
    async removeItem(key:string):Promise<void>{
      checkKey(key);
      await invoke('removeSession',{key});
    },
  };
}
export function nativeVaultAvailable():boolean {
  try {
    return typeof (window as Window & {Capacitor?:Partial<Bridge>}).Capacitor?.nativePromise==='function';
  } catch { return false; }
}
export function nativeAuthStorageForWindow(){
  const nativeWindow=window as Window & {Capacitor?:Partial<Bridge>};
  // WebKit can deny access to either storage getter independently.
  for(const area of ['localStorage','sessionStorage'] as const){
    try{purgeLegacyNativeAuth(nativeWindow[area]);}catch{/* Never read or import legacy tokens. */}
  }
  return nativeSessionVault();
}

// Rechecking a delayed Auth response must not rerun browser storage cleanup.
export function nativeSessionVault(){
  const nativeWindow=window as Window & {Capacitor?:Partial<Bridge>};
  // Capacitor can become available after the SDK is constructed. Resolve
  // it on each attempt, so an unavailable vault never looks like sign-out
  // and a retry can read the original account without rebuilding the client.
  const storage=createNativeAuthStorage({
    nativePromise(plugin,method,options){
      const bridge=nativeWindow.Capacitor;
      if(typeof bridge?.nativePromise!=='function')throw new Error('Bridge unavailable');
      return bridge.nativePromise(plugin,method,options);
    },
  });
  return {
    ...storage,
    async getItem(key:string) {
      const raw=await storage.getItem(key);
      // A missing item is a legitimate signed-out state. An unreadable
      // session must never reach Auth as a value it can discard on recovery.
      // Companion keys (PKCE and user) have different formats.
      if(raw===null || !key.endsWith('-auth-token'))return raw;
      try {
        const session=JSON.parse(raw);
        if(typeof session?.access_token==='string' && session.access_token.trim() &&
           typeof session.refresh_token==='string' && session.refresh_token.trim() &&
           Number.isSafeInteger(session.expires_at) && session.expires_at>0)return raw;
      } catch { /* Do not forward parser output containing session bytes. */ }
      throw new Error('Invalid stored native session');
    },
  };
}
