"""Add one offline fixture to an exported 951 source tree, before its web build."""
import hashlib
from pathlib import Path
import sys

# Exact 42b5e79a src/lib/nativePreviewSmoke.ts. Reject reapplication or drift.
ORIGINAL = "d903b58efc38437af7d7c402db6f950344f28264bb0c3818d0157415eba4c760"
MARKER = " await bridge.nativePromise('RunnitSessionVault','previewSmokeComplete',{});"
IMPORTS = """import {rememberActiveDuelId,readActiveDuelId} from './activeDuelStorage.ts';
import {rememberPendingFinish,readPendingFinish} from './pendingDuelFinish.ts';
import {setEffectsVolume} from './arcadeRaceAudio.ts';
"""

# The original previewPing already requires DEBUG, Simulator, the correct bundle
# and a valid launch nonce. Neither the separate challenge nor a session reaches
# the marker. The production Supabase storage key is never used by this fixture.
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
    (" if(await storage.getItem(upgradeKey)!==null", "empty-install"),
    (" rememberActiveDuelId(userId,duelId);", "pending-finish"),
    (" await storage.setItem(upgradeKey,proof);", "upgrade-write"),
    (" if(await storage.getItem(upgradeKey)!==proof", "readback"),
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


def instrument(tree: Path):
    smoke = tree / "src/lib/nativePreviewSmoke.ts"
    if smoke.is_symlink() or hashlib.sha256(smoke.read_bytes()).hexdigest() != ORIGINAL:
        raise ValueError("Expected unmodified 951 smoke source")
    source = smoke.read_text()
    if source.count(MARKER) != 1:
        raise ValueError("Expected a single 951 completion")
    source = source.replace(MARKER, SEED + MARKER)
    for anchor, phase in PHASES:
        if source.count(anchor) != 1:
            raise ValueError("Expected unique phase anchor")
        source = source.replace(anchor, f" showUpgradePhase('{phase}');\n" + anchor)
    smoke.write_text(IMPORTS + source + DIAGNOSTIC)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Expected an exported 951 source tree")
    instrument(Path(sys.argv[1]))
