import { useLayoutEffect, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import { subscribePrivateVisit } from '../lib/contactRefresh';
import { courseForeground } from '../lib/courseForeground';
import Nav from '../street/ui/Nav';

// Only for browsing server versions. Retire the entire detail, including
// the player and any open delete, share or report confirmation. Session
// training times and local drafts live outside this boundary.
export default function VisibleCourse({session,userId,children}:{
  session:AbortSignal; userId:string; children:ReactNode;
}) {
  const [view,show]=useState<'hidden'|'offline'|'visible'>('hidden');
  useLayoutEffect(()=>{
    let mounted=false;
    const close=subscribePrivateVisit(session,()=>show('visible'),offline=>{
      const retire=()=>show(offline?'offline':'hidden');
      // WebKit can deliver disconnect and reconnect in the same batch.
      // Commit the unmount first. Initial setup and logout are synchronous
      // with React's own lifecycle and must not trigger a nested flush.
      if(mounted && !session.aborted)flushSync(retire);
      else retire();
    },window,document);
    mounted=true;
    return close;
  },[session]);
  if(session.aborted || view==='hidden')return null;
  if(view==='visible')return <>{children}</>;
  return <main className="aero-page rt-page account-routes" data-route-view="offline">
    <div className="aero-wrap st-stack">
      <section className="aero-glass st-box rt-sharing rt-disconnected">
        <h1><WifiOff size={25} aria-hidden/> Offline</h1>
        <p role="status">Sobald du wieder online bist, prüfen wir den Zugriff auf die Strecke erneut.</p>
        <Link className="aero-button" to="/routes">Meine Strecken</Link>
      </section>
    </div>
    <Nav userId={userId} account/>
  </main>;
}

// Observe before fetching the route or loading the lazy training screen.
// Keep a completed attempt mounted but never show its old version on return.
export function useTrainingVisit(session:AbortSignal, enabled:boolean) {
  const [visit,show]=useState<'initial'|'hidden'|'returned'>(()=>courseForeground().visible()?'initial':'hidden');
  useLayoutEffect(()=>{
    if(!enabled)return;
    const foreground=courseForeground();
    const retire=()=>show('hidden');
    const suspend=()=>{
      // WebKit can deliver hide and show before React commits a batch.
      // Commit the interruption before any queued GPS callback can run.
      flushSync(retire);
    };
    const update=()=>{
      if(!foreground.visible())suspend();
      else if(!session.aborted)show(previous=>previous==='hidden'?'returned':previous);
    };
    const unsubscribe=foreground.subscribe(update);
    session.addEventListener('abort',retire);
    if(session.aborted || !foreground.visible())retire();
    return ()=>{
      session.removeEventListener('abort',retire);
      unsubscribe();
    };
  },[session,enabled]);
  return enabled ? visit : 'initial';
}
