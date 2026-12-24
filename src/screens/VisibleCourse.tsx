import { useLayoutEffect, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import { subscribePrivateVisit } from '../lib/contactRefresh';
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

// Training keeps its completed time in memory across the same boundary.
// Only the view is retired while the caller rechecks the inspected version.
export function useCourseVisibility(session:AbortSignal, enabled=true) {
  const [visible,show]=useState(()=>document.visibilityState==='visible');
  useLayoutEffect(()=>{
    if(!enabled)return;
    let away=false;
    const retire=()=>show(false);
    const suspend=()=>{
      // WebKit can deliver hide and show before React commits a batch.
      // Unmount now so the next view must verify the account and version.
      flushSync(retire);
    };
    const update=()=>{
      if(document.visibilityState!=='visible')suspend();
      else if(!away && !session.aborted)show(true);
    };
    const leave=()=>{away=true;suspend();};
    const resume=()=>{away=false;update();};
    document.addEventListener('visibilitychange',update);
    window.addEventListener('pagehide',leave);
    window.addEventListener('pageshow',resume);
    session.addEventListener('abort',retire);
    show(!session.aborted && document.visibilityState==='visible');
    return ()=>{
      session.removeEventListener('abort',retire);
      document.removeEventListener('visibilitychange',update);
      window.removeEventListener('pagehide',leave);
      window.removeEventListener('pageshow',resume);
    };
  },[session,enabled]);
  return (!enabled || visible) && !session.aborted;
}
