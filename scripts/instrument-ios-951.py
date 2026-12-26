"""Add the offline upgrade checks to an exported 951 tree, before its web build."""
import hashlib
from pathlib import Path
import sys

# Exact 42b5e79a inputs. Reject reapplication or drift.
ORIGINAL = "d903b58efc38437af7d7c402db6f950344f28264bb0c3818d0157415eba4c760"
CLIENT = "c02f8edc070630545baa046d9a3c4c9f3bdd9041bd570c7d10a5d30469cc4a90"
HTML = "4d6415d082cfa9b9ff935f477b2b4e7765870c742cb8971301ec527ffdb1b590"
TRANSPORT = "33a137c74924add136f3b4de389f33a89412f6cdb53e865d684d9e62f01973f1"
ORIGIN = "'self' capacitor://localhost"
POLICY = "; ".join([
    "default-src 'none'", "connect-src " + ORIGIN, "script-src " + ORIGIN,
    "style-src " + ORIGIN + " 'unsafe-inline'", "font-src " + ORIGIN + " data:",
    "media-src " + ORIGIN + " blob: data:", "img-src " + ORIGIN + " blob: data:",
    "worker-src " + ORIGIN + " blob:", "base-uri 'none'", "form-action 'none'",
])
CSP = '<meta http-equiv="Content-Security-Policy" content="' + POLICY + '">'
MARKER = " await bridge.nativePromise('RunnitSessionVault','previewSmokeComplete',{});"
IMPORTS = """import {rememberActiveDuelId,readActiveDuelId} from './activeDuelStorage.ts';
import {rememberPendingFinish,readPendingFinish} from './pendingDuelFinish.ts';
import {setEffectsVolume} from './arcadeRaceAudio.ts';
import {supabase} from './supabaseClient.ts';
import {getOfflineSession,assertOfflineAccount} from '../../scripts/ios-offline-account.ts';
"""

# The original previewPing already requires DEBUG, Simulator, the correct bundle
# and a valid launch nonce. Neither the separate challenge nor a session reaches
# the marker. The SDK uses its normal key for the offline .invalid origin.
SEED = """
 for(let i=0;i<300&&document.visibilityState!=='visible';i++)
   await new Promise(resolve=>setTimeout(resolve,100));
 if(import.meta.env.VITE_IOS_PREVIEW_SMOKE!=='true'||
    import.meta.env.VITE_SUPABASE_URL!=='https://runnit-preview.invalid'||
    import.meta.env.VITE_SUPABASE_ANON_KEY!=='preview-not-a-real-key'||
    !['capacitor://localhost','capacitor://localhost/'].includes(window.location.href)||
    document.visibilityState!=='visible')
   throw new Error('Offline simulator required');
 const upgradeKey='sb-runnit-upgrade951-auth-token';
 const userId='00000000-0000-4000-8000-000000000951';
 const activeKey='runnit:active-duel:v1:'+userId;
 const pendingKey='runnit:pending-finish:v1:'+userId;
 const setting='runnit:sfx-volume';
 const authKey='sb-runnit-preview-auth-token';
 const webEmpty=()=>[localStorage,sessionStorage].every(store=>
   [authKey,authKey+'-user',authKey+'-code-verifier'].every(k=>store.getItem(k)===null));
 const welcome=()=>document.visibilityState==='visible'&&
   ['capacitor://localhost','capacitor://localhost/'].includes(window.location.href);
 const ensureSignedOut=async()=>{
   assertOfflineAccount();
   if(!welcome()||!webEmpty()||await storage.getItem(authKey)!==null)
     throw new Error('Expected empty offline vault');
   const current=await supabase.auth.getSession();
   if(current.error||current.data.session!==null)
     throw new Error('Expected signed-out simulator');
 };
 await ensureSignedOut();
 if(await storage.getItem(upgradeKey)!==null||
    [upgradeKey,activeKey,pendingKey,setting].some(k=>localStorage.getItem(k)!==null))
   throw new Error('Expected empty upgrade fixture');
 const bytes=crypto.getRandomValues(new Uint8Array(16));
 bytes[6]=(bytes[6]&15)|64;
 bytes[8]=(bytes[8]&63)|128;
 const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 const duelId=[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
 const startedAt=Date.now()-30000;
 const proof=JSON.stringify({schema:'runnit-951-upgrade-v1',userId,duelId,startedAt});
 const finish={userId,duelId,startedAt,timeMs:12900,targetDistanceM:75};
 rememberActiveDuelId(userId,duelId);
 if(!rememberPendingFinish(finish))throw new Error('Upgrade finish unavailable');
 setEffectsVolume(0.37);
 await storage.setItem(upgradeKey,proof);
 // Allow WebKit to persist its pending writes before simctl terminates 951.
 // Only independent reads by the next installation can prove persistence.
 await new Promise(resolve=>setTimeout(resolve,1500));
 if(await storage.getItem(upgradeKey)!==proof||localStorage.getItem(upgradeKey)!==null||
    readActiveDuelId(userId)!==duelId||localStorage.getItem(setting)!=='0.37'||
    JSON.stringify(readPendingFinish(userId,duelId))!==JSON.stringify(finish))
   throw new Error('Upgrade fixture mismatch');
 // Keep the account separate from the 951 pending finish. Only the original
 // SDK writes its session, through the unmodified native auth adapter.
 await ensureSignedOut();
 const owner='00000000-0000-4000-8000-000000000953';
 const credentials=getOfflineSession();
 const login=await supabase.auth.setSession(credentials);
 if(login.error||login.data.user?.id!==owner||login.data.session?.user.id!==owner)
   throw new Error('Offline account login failed');
 // The historical auth listener commits this control on the welcome route.
 const signedIn=()=>document.querySelector('nav [aria-label="Angemeldet"]');
 for(let i=0;i<100&&!signedIn();i++)await new Promise(resolve=>setTimeout(resolve,100));
 if(!welcome()||!signedIn())throw new Error('Missing authenticated welcome');
 const session=await supabase.auth.getSession();
 const verified=await supabase.auth.getUser();
 if(session.error||verified.error||verified.data.user?.id!==owner||
    session.data.session?.user.id!==owner||session.data.session.access_token!==credentials.access_token||
    session.data.session.refresh_token!==credentials.refresh_token)
   throw new Error('Offline SDK session mismatch');
 const history=await supabase.from('ghost_run_sessions')
   .select('id,user_id,created_at,target_distance_m,run_state,elapsed_ms,steps_count,observed_distance_m')
   .eq('user_id',owner).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(6);
 const row=history.data?.[0];
 if(history.error||history.data?.length!==1||row?.id!=='10000000-0000-4000-8000-000000000953'||
    row.user_id!==owner||row.run_state!=='finished'||row.elapsed_ms!==12340||
    row.target_distance_m!==75||row.observed_distance_m!==75)
   throw new Error('Offline archive mismatch');
 const persisted=JSON.parse(await storage.getItem(authKey)??'null');
 if(persisted?.user?.id!==owner||persisted.access_token!==credentials.access_token||
    persisted.refresh_token!==credentials.refresh_token||await storage.getItem(upgradeKey)!==proof||
    !webEmpty()||!welcome()||!signedIn())
   throw new Error('Offline account storage mismatch');
 assertOfflineAccount();
"""


# Only a fixed phase name can appear in the offline failure screenshot.
# Neither exceptions nor native arguments ever enter the page or CI log.
PHASES = (
    (" const bridge=(window", "bridge"),
    (" const ping=await bridge.", "sensor"),
    ("   await storage.setItem(key,payload);", "vault-write"),
    ("   if(await storage.getItem(key)", "vault-read"),
    ("   await storage.removeItem(key);", "vault-remove"),
    (" if(await storage.getItem(key)!==null)", "vault-empty"),
    (" for(let i=0;i<300&&", "foreground"),
    (" if(import.meta.env.VITE_IOS_PREVIEW_SMOKE", "origin"),
    (" const authKey=", "auth-empty"),
    (" if(await storage.getItem(upgradeKey)!==null", "empty-install"),
    (" rememberActiveDuelId(userId,duelId);", "pending-finish"),
    (" await storage.setItem(upgradeKey,proof);", "upgrade-write"),
    (" if(await storage.getItem(upgradeKey)!==proof", "readback"),
    (" const credentials=", "auth-login"),
    (" const signedIn=", "auth-welcome"),
    (" const session=await", "auth-session"),
    (" const history=await", "auth-archive"),
    (" const persisted=", "auth-vault"),
    (MARKER, "complete"),
)

DIAGNOSTIC = """
function showUpgradePhase(phase:string):void {
 if(import.meta.env.VITE_IOS_PREVIEW_SMOKE!=='true'||
    import.meta.env.VITE_SUPABASE_URL!=='https://runnit-preview.invalid'||
    !isBundledIosLocation(window.location.href))return;
 const id='runnit-951-offline-phase';
 let badge=document.getElementById(id);
 if(!badge){
   badge=document.createElement('div');
   badge.id=id;
   badge.style.cssText='position:fixed;bottom:12%;left:6%;z-index:2147483647;background:#001930;color:#fff;padding:10px;font:16px monospace;pointer-events:none';
   document.body.appendChild(badge);
 }
 badge.textContent='951 TEST / '+phase;
}
"""


def checked(path: Path, digest: str):
    if path.is_symlink() or not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError("Unexpected simulator input")
    return path.read_text()


def instrument(tree: Path):
    smoke = tree / "src/lib/nativePreviewSmoke.ts"
    client = tree / "src/lib/supabaseClient.ts"
    index = tree / "index.html"
    fixture = tree / "scripts/ios-offline-account.ts"
    source = checked(smoke, ORIGINAL)
    sdk = checked(client, CLIENT)
    html = checked(index, HTML)
    offline = checked(Path(__file__).with_name(fixture.name), TRANSPORT)
    if source.count(MARKER) != 1:
        raise ValueError("Expected a single 951 completion")
    source = source.replace(MARKER, SEED + MARKER)
    for anchor, phase in PHASES:
        if source.count(anchor) != 1:
            raise ValueError("Expected unique phase anchor")
        source = source.replace(anchor, f" showUpgradePhase('{phase}');\n" + anchor)
    # Preserve every auth option, the historical listener and default key.
    sdk = sdk.replace("  auth: {", "  global: { fetch: offlineFetch },\n  auth: {")
    sdk += "\nimport { offlineFetch } from '../../scripts/ios-offline-account.ts';\n"
    with fixture.open("x") as output:
        output.write(offline)
    index.write_text(html.replace("<head>", "<head>\n    " + CSP))
    client.write_text(sdk)
    smoke.write_text(IMPORTS + source + DIAGNOSTIC)


def verify_built_web(tree: Path):
    html = (tree / "dist/index.html").read_text()
    if html.count(CSP) != 1 or not 0 < html.index(CSP) < html.find("<script"):
        raise ValueError("Missing 951 offline simulator policy")
    checked(tree / "scripts/ios-offline-account.ts", TRANSPORT)


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[2] == "--verify-built-web":
        verify_built_web(Path(sys.argv[1]))
    elif len(sys.argv) == 2:
        instrument(Path(sys.argv[1]))
    else:
        raise SystemExit("Expected an exported 951 source tree")
