import {useMemo,useSyncExternalStore} from 'react';
import {matchesArt,preferenceKey,profileLook} from './settings.ts';

type View='profile'|'inline'|'theater'|'map'|'podium'|'off';
const empty={saved:undefined,change:0};
const inactive={subscribe:()=>()=>{},snapshot:()=>empty};

// Keep the revision local. An event for another account must not
// invalidate this runner's transient image on a later React render.
export function outfitStore(userId?:string,view:View='profile') {
  // A public route must never read a private profile, even without a path.
  if(view==='off')return inactive;
  const profile=view==='profile';
  const look = preferenceKey(userId,'runner');
  const art = preferenceKey(userId,'runnerArt');
  let state = {saved:profileLook(userId),change:0};
  function subscribe(repaint: () => void) {
    function refresh(identityOnly:boolean) {
      const saved=profileLook(userId);
      if(identityOnly&&(state.saved?matchesArt(state.saved,saved,null):!saved))return;
      state={saved,change:state.change+1};
      repaint();
    }
    // The profile also needs a fresh image after exporting the same kit.
    // Map, replay and podium GL scenes only depend on the 12 outfit IDs.
    function changed() { refresh(!profile); }
    // A save can precede React's subscription or happen while the WebView
    // is suspended. Keep an unchanged runner's live rendering intact.
    function reconcile(event?:Event) {
      // iOS may resume the scene while the WebView has stayed visible.
      // Events bubbling from a child control are not app transitions.
      if(event && event.target!==document)return;
      if(!document.hidden)refresh(true);
    }
    function storage({key}:StorageEvent) {
      if(key===null || key===look || (profile&&key===art)) changed();
    }
    window.addEventListener('runnit:outfit', changed);
    window.addEventListener('storage', storage);
    window.addEventListener('pageshow', changed);
    document.addEventListener('resume',reconcile);
    document.addEventListener('visibilitychange',reconcile);
    reconcile();
    return () => {
      window.removeEventListener('runnit:outfit', changed);
      window.removeEventListener('storage', storage);
      window.removeEventListener('pageshow', changed);
      document.removeEventListener('resume',reconcile);
      document.removeEventListener('visibilitychange',reconcile);
    };
  }
  return {subscribe,snapshot:()=>state};
}

export function useSavedOutfit(userId?:string,view:View='profile') {
  // Opening and closing the theater rechecks storage without a per-frame read.
  const {subscribe,snapshot} = useMemo(()=>outfitStore(userId,view),[userId,view]);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
