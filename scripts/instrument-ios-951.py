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
 for(let i=0;i<50&&document.visibilityState!=='visible';i++)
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


def instrument(tree: Path):
    smoke = tree / "src/lib/nativePreviewSmoke.ts"
    if smoke.is_symlink() or hashlib.sha256(smoke.read_bytes()).hexdigest() != ORIGINAL:
        raise ValueError("Expected unmodified 951 smoke source")
    source = smoke.read_text()
    if source.count(MARKER) != 1:
        raise ValueError("Expected a single 951 completion")
    smoke.write_text(IMPORTS + source.replace(MARKER, SEED + MARKER))


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Expected an exported 951 source tree")
    instrument(Path(sys.argv[1]))
