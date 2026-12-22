/// <reference types="vite/client" />
import { createClient } from '@supabase/supabase-js';
import { withRequestDeadline } from './requestDeadline.ts';
import { createAccountAuthTransport } from './accountAuthTransport.ts';
import { browserAuthStorage } from './browserAuthStorage.ts';
import { isNativeAuthRuntime } from './authRedirect';
import { nativeAuthStorageForWindow, nativeSessionVault, nativeVaultAvailable } from './nativeAuthStorage';

// Vite only rewrites statically referenced import.meta.env.VITE_* variables.
// Dynamic/optional access (import.meta?.env?.[name]) leaves the local dev
// server with an empty URL even when the public VITE_ variables are set.
const vitePublicEnv: Record<string, string | undefined> = {
  VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
  VITE_SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY,
};

function getEnv(nameVariants: string[]): string | undefined {
  for (const name of nameVariants) {
    // Process env fallback is used for non-Vite tools; browser values are
    // compile-time Vite env constants, not dynamic client-side secrets.
    // @ts-ignore process.env is optional in browser bundlers.
    const val = vitePublicEnv[name] ?? (typeof process !== 'undefined' ? process.env?.[name] : undefined);
    if (val) return val;
  }
  return undefined;
}

const SUPABASE_URL = getEnv(['VITE_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'REACT_APP_SUPABASE_URL']);
const SUPABASE_ANON_KEY = getEnv(['VITE_SUPABASE_ANON_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'REACT_APP_SUPABASE_ANON_KEY']);

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  // Fail loudly during development so misconfiguration is obvious.
  console.warn('[Supabase] Missing public URL/anon key. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY');
}

// The offline simulator supplies its own fetch here, behind the same guard.
// The standard SDK header is a compatibility hint, never a permission.
const transport: { global: { fetch?: typeof fetch; headers: Record<string, string> } } = {
  global: { headers: { 'X-Client-Info': 'runnit/sprint-60-v1' } },
};
// Match the pinned SDK's default key. Never replace browser storage or
// copy a native Keychain item to the browser.
const accountKey = () => 'sb-' + new URL(SUPABASE_URL || '').hostname.split('.')[0] + '-auth-token';
const browserStorage = isNativeAuthRuntime() ? undefined : browserAuthStorage();
function readBrowserSession() {
  return browserStorage?.getItem(accountKey());
}
function readRefreshSession() {
  if (!isNativeAuthRuntime()) return readBrowserSession();
  return withRequestDeadline(() => nativeSessionVault().getItem(accountKey()));
}
export const accountAuthTransport = createAccountAuthTransport(
  transport.global.fetch, SUPABASE_URL, readBrowserSession, readRefreshSession);

// Persist the Supabase session in this browser across refreshes and restarts.
// Keep the SDK's default storage key so existing users remain signed in.
// Browser storage is isolated between Safari, in-app browsers and URL origins.
const createAccountClient = () => createClient(SUPABASE_URL || '', SUPABASE_ANON_KEY || '', {
  global: { ...transport.global, fetch: accountAuthTransport.fetch },
  auth: {
    persistSession: true,
    ...(isNativeAuthRuntime() ? { storage: nativeAuthStorageForWindow() } : { storage: browserStorage }),
    autoRefreshToken: true,
    // Native URL callbacks are not implemented; never import tokens from a WebView URL.
    detectSessionInUrl: !isNativeAuthRuntime(),
    flowType: 'implicit',
  },
});

// The SDK subscribes to Auth and starts its refresh loop in the constructor.
// A native bridge may already exist while iOS still denies Keychain access.
// Probe the same item before constructing Auth. Never cache or reuse its value.
export type SupabaseClientType = ReturnType<typeof createAccountClient>;
export let supabase: SupabaseClientType;
if (!isNativeAuthRuntime()) supabase = createAccountClient();

let opening: Promise<boolean> | undefined;
export function ensureAccountClient(): Promise<boolean> {
  if (supabase) return Promise.resolve(true);
  if (opening) return opening;
  if (!nativeVaultAvailable()) return Promise.resolve(false);
  opening = withRequestDeadline(async () => {
    await nativeAuthStorageForWindow().getItem(accountKey());
  }).then(() => {
    if (!nativeVaultAvailable()) return false;
    supabase = createAccountClient();
    return true;
  }).catch(() => false).finally(() => { opening = undefined; });
  return opening;
}
