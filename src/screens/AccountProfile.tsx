import { historySelection } from '../lib/historySelection';
import { routeAward } from '../lib/accountRouteHistory';
import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { useRunnerHistory } from '../hooks/useRunnerHistory';
import { accountSprintProfile } from '../lib/accountSprintProfile';
import { sprintSelection } from '../street/ui/sprintSelection';
import { ProfileView } from '../street/ui/ProfileView';

type Props = {userId:string; name:string; sessionSignal?:AbortSignal; signOut:()=>Promise<void>};

// Keep the guest view outside every private history and session hook.
export function GuestProfile() {
  return <ProfileView account failed={false} refresh={()=>{}}
    session={<Link className="aero-button" to="/profile?classic=1">Weitere Einstellungen</Link>}/>;
}

export default function AccountProfile({userId,name,sessionSignal,signOut}:Props) {
  const navigate=useNavigate();
  const [initialDistance]=useState(()=>sprintSelection('').distance);
  const {races,ghostSessions,loading,hasBoundedHistory,error,refresh,now}=useRunnerHistory(userId,false,sessionSignal);
  const confirmation=useRef<HTMLDialogElement>(null);
  const pending=useRef(false);
  const [leaving,leave]=useState(false);
  const [failed,warn]=useState(false);
  const data=useMemo(()=>{
    if((loading&&!hasBoundedHistory)||error||sessionSignal?.aborted)return;
    const profile=accountSprintProfile(races,ghostSessions,now.getTime(),sessionSignal,initialDistance);
    const from=now.getTime()-28*86400000;
    const form=profile.recent.filter(row=>row.distance===profile.distance&&row.at>from)
      .slice(0,10).reverse().map(row=>row.ms);
    return {...profile,form};
  },[loading,hasBoundedHistory,error,now,races,ghostSessions,sessionSignal,initialDistance]);
  async function logout(){
    if(pending.current||!confirmation.current?.open||sessionSignal?.aborted)return;
    pending.current=true;
    // Do not trap the runner in a modal while the server is unreachable.
    confirmation.current.close();
    leave(true);
    warn(false);
    try { await signOut(); }
    catch {
      pending.current=false;
      if(!sessionSignal?.aborted){ warn(true); leave(false); }
    }
  }
  return <ProfileView userId={userId} name={name} data={data} account
    openRun={sessionSignal?(mode,id)=>{
      if(!sessionSignal.aborted)navigate('/stats?history=1',{state:historySelection(sessionSignal,mode,id)});
    }:undefined} sessionRoute={routeAward(sessionSignal).pinned} failed={!!error} refresh={refresh} session={<><footer className="st-session">
      <Link className="aero-button" to="/profile?classic=1">Konto &amp; Datenschutz</Link>
      <small>{routeAward(sessionSignal).earned?'Inkl. 50 XP für diese Sitzung':'Privater Fortschritt · Geladene Läufe'}</small>
      <button type="button" aria-haspopup="dialog" disabled={leaving} onClick={event=>{
        if(pending.current||sessionSignal?.aborted)return;
        warn(false);
        // Safari does not focus a tapped button before showModal.
        event.currentTarget.focus({preventScroll:true});
        confirmation.current?.showModal();
      }}><LogOut aria-hidden size={18}/>{leaving?'Melde ab …':'Abmelden'}</button>
      {failed&&<p role="alert">Abmeldung fehlgeschlagen. Prüfe deine Verbindung und versuche es erneut.</p>}
    </footer>
    <dialog ref={confirmation} className="st-signout" aria-labelledby="signout-title" aria-describedby="signout-detail">
      <h2 id="signout-title">Überall abmelden?</h2>
      <p id="signout-detail">Du musst dich auf allen Geräten neu anmelden. Streckenentwürfe, Zeiten und Ghosts, die nur für diese Sitzung gelten, gehen verloren.</p>
      <div>
        <button type="button" className="aero-cta" disabled={leaving} onClick={()=>confirmation.current?.close()}>Angemeldet bleiben</button>
        <button type="button" className="aero-button" disabled={leaving} onClick={logout}>Abmelden</button>
      </div>
    </dialog></>}/>;
}
