import { PortraitContext } from './portraitSession.ts';
import { useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { currentRunnerArt, teamLook, readPref, isRunnerImage, matchesArt, type Identity, type Look } from './settings';
import { useSavedOutfit } from './savedOutfit.ts';
export { useSavedOutfit };

// Only a capture of this exact outfit may represent the user.
// No image or identifying data is sent to another account.
export type Frame = 'head' | 'portrait' | 'body' | 'top' | 'legs' | 'shoes';
const noSubscription=()=>()=>{};
type Props = Identity & { preparePortrait?:boolean; portraitBadge?:boolean; imageOnly?: boolean; renderMissing?:boolean; look?: Look; portrait?: boolean; head?: boolean; className?: string; frame?:Frame };

// Home needs one portrait for the greeting and a smaller cut of that same
// portrait in the standings. Profile can show the full body alongside an
// avatar, so keep its existing shared three-frame request.
export function runnerFrame({frame,look,head,portrait,preparePortrait,portraitBadge}:Props) {
  const camera = frame ?? (head ? 'head' : portrait ? 'portrait' : 'body');
  const portraitOnly = !frame && !look && (
    (camera==='portrait' && !!preparePortrait) || (camera==='head' && !!portraitBadge)
  );
  return {camera,portraitOnly};
}

// The still renderer fetches the mesh before opening its WebGL2 context.
// Skip that work when the API is absent, without allocating a probe canvas.
export function canCaptureRunner(camera:Frame):camera is 'head'|'portrait'|'body' {
  return typeof WebGL2RenderingContext!=='undefined' &&
    (camera==='head'||camera==='portrait'||camera==='body');
}

export default function Runner(props: Props) {
  const {userId,preparePortrait,imageOnly,renderMissing=true,look,className,frame}=props;
  const {saved, change} = useSavedOutfit(userId);
  const kit = look ?? saved;
  const {camera,portraitOnly} = runnerFrame(props);
  const session=useContext(PortraitContext);
  // Reuse a verified portrait across the lobby, its tabs and chat badges.
  // Explicit crops and unsaved looks never use the signed-in image.
  const canReuse=portraitOnly || (camera==='portrait'&&!frame&&!look&&(imageOnly||!renderMissing));
  const reader=canReuse?session:undefined;
  const snapshotPortrait=()=>kit&&reader?.read(userId,kit);
  const portraitSrc=useSyncExternalStore(reader?.subscribe??noSubscription,snapshotPortrait,snapshotPortrait);
  const writer=preparePortrait&&!frame&&!look?session:undefined;
  // A well-formed data URL can still contain a truncated image. Retire
  // only this read of this frame, without retaining private image bytes
  // in the error state or overwriting the other cameras on the device.
  const [retry,recheck]=useState(0);
  const attempt=useMemo(()=>Symbol(),[frame,camera,userId,look,kit,change,retry]);
  const [rejected,reject]=useState<symbol>();
  const cached = useMemo(() => {
    if(!kit)return;
    if(camera!=='body'&&camera!=='portrait'&&camera!=='head')return;
    // A personal capture belongs to the saved outfit, never to an unrelated
    // slot, the default after logout, or a temporarily unreadable preference.
    if(!frame&&!look&&rejected!==attempt){
      const stored=readPref(userId,'runner');
      if(stored)try{
        const art=JSON.parse(readPref(userId,'runnerArt') || 'null');
        if(currentRunnerArt(kit,art,camera)&&matchesArt(kit,art.look,stored)&&isRunnerImage(art[camera])){
          const width=camera==='body'?176:160, height=camera==='body'?376:160;
          return {viewport:'0 0 '+width+' '+height, width,height,src:art[camera],onError:()=>reject(attempt)};
        }
      }catch{ /* Ignore incomplete image caches. */ }
    }
    // Same geometry, visor, palette and camera as the first TeamStudio draw.
    // These local stills also cover first paint and devices without WebGL.
    const preset=teamLook(kit.model===1?1:0,false);
    if(!matchesArt(kit,preset,null))return;
    const source='/street/athletes/'+(kit.model===1?'zoe':'zak');
    return camera==='body'
      ? {viewport:'0 0 464 1000',width:464,height:1000,src:source+'-body.webp'}
      : {viewport:camera==='head'?'40 6 280 280':'0 0 360 360',width:360,height:360,src:source+'-portrait.webp'};
  },[frame,camera,userId,look,kit,attempt,rejected]);
  // The SVG image may already have failed by the time a new pageshow
  // subscription observes the same URL. Verify only private data URLs, never
  // refetch a preset or start WebGL in a read-only race view.
  useEffect(()=>{
    const fail=cached?.onError;
    if(!fail||!cached||typeof Image==='undefined')return;
    const probe=new Image();
    if(typeof probe.decode!=='function')return;
    let active=true;
    probe.src=cached.src;
    void probe.decode().catch(()=>{if(active)fail();});
    return ()=>{active=false;};
  },[cached]);
  const [rendered,setRendered]=useState<{kit:Look,owner?:string,src:string,cut:Frame,crop:boolean}>();
  useEffect(()=>{
    // Do not compile a shader and synchronously read three images while
    // acquiring the server clock or counting down to a measured start.
    if(cached||portraitSrc||!kit||imageOnly||!renderMissing||!canCaptureRunner(camera))return;
    const accept=writer?.prepare(userId,kit);
    let active=true,release:(()=>void)|undefined;
    void import('./studio/profileStill').then(async({requestStills})=>{
      if(!active)return;
      // Head badges crop the same square used by the greeting and lobby.
      const crop=camera==='head'&&(portraitOnly||!!accept);
      const task=requestStills(userId,kit,portraitOnly||crop);
      release=task.release;
      const images=await task.images;
      if(active&&images){
        accept?.(images.portrait);
        const src=crop?images.portrait:images[camera];
        if(src)setRendered({kit,owner:userId,src,cut:camera,crop});
      }
    }).catch(()=>{ /* Keep the mark on a device without a matching 3D frame. */ });
    return ()=>{active=false;release?.();};
  },[kit,userId,cached,camera,imageOnly,renderMissing,writer,portraitOnly,portraitSrc]);
  const width=camera==='body'?176:160,height=camera==='body'?376:160;
  const transient=portraitSrc?{src:portraitSrc,width,height,viewport:camera==='head'?'18 3 124 124':'0 0 '+width+' '+height}:undefined;
  const image=cached??transient??(rendered&&rendered.kit===kit&&rendered.owner===userId&&rendered.cut===camera?
    {src:rendered.src,width,height,viewport:rendered.crop?'18 3 124 124':'0 0 '+width+' '+height}:undefined);
  // The Creator can repair an image without changing any outfit IDs while
  // this view is suspended. Retry only a missing read-only frame. A live
  // renderer or an already verified portrait needs no work on resume.
  const missing=!image && !!kit && !frame && !look && (imageOnly || !renderMissing);
  useEffect(()=>{
    if(!missing)return;
    function resume(event:Event){
      if(event.target===document&&!document.hidden)recheck(n=>n+1);
    }
    document.addEventListener('resume',resume);
    document.addEventListener('visibilitychange',resume);
    return ()=>{
      document.removeEventListener('resume',resume);
      document.removeEventListener('visibilitychange',resume);
    };
  },[missing]);
  if(image)return <svg viewBox={image.viewport} role="img" aria-label="Persönlicher Runner" className={className}
    data-view={camera} xmlns="http://www.w3.org/2000/svg"><image href={image.src} width={image.width} height={image.height}
      onError={cached?.onError}/></svg>;
  if(imageOnly)return null;
  return <svg viewBox="0 0 64 64" className={className} role="img" aria-label="Profilbild nicht verfügbar"
    data-view={camera} data-unavailable="true" xmlns="http://www.w3.org/2000/svg">
    <path fill="#bdff00" d="M7 19h20l-9 26H7l6-17H4zm24 0h25l-4 10h-8l-6 16H26l6-16h-5z"/>
  </svg>;
}
