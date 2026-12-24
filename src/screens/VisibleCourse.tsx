import { useLayoutEffect, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';

// Keep the session's training times outside this boundary. Discard fetched
// geometry, pending reads and the current player before the app resumes.
export default function VisibleCourse({session,children}:{session:AbortSignal;children:ReactNode}) {
  const visible=useCourseVisibility(session);
  return visible ? <>{children}</> : null;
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
