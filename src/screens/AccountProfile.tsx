import { historySelection } from '../lib/historySelection';
import { routeAward } from '../lib/accountRouteHistory';
import { useMemo, useState } from 'react';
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
  const {races,ghostSessions,loading,error,refresh,now}=useRunnerHistory(userId,false,sessionSignal);
  const [leaving,leave]=useState(false);
  const [failed,warn]=useState(false);
  const data=useMemo(()=>{
    if(loading||error)return;
    const profile=accountSprintProfile(races,ghostSessions,now.getTime(),sessionSignal,initialDistance);
    const from=now.getTime()-28*86400000;
    const form=profile.recent.filter(row=>row.distance===profile.distance&&row.at>from)
      .slice(0,10).reverse().map(row=>row.ms);
    return {...profile,form};
  },[loading,error,now,races,ghostSessions,sessionSignal,initialDistance]);
  async function logout(){
    if(leaving||sessionSignal?.aborted)return;
    leave(true);
    warn(false);
    try { await signOut(); }
    catch { warn(true); leave(false); }
  }
  return <ProfileView userId={userId} name={name} data={data} account
    openRun={sessionSignal?(mode,id)=>{
      if(!sessionSignal.aborted)navigate('/stats?history=1',{state:historySelection(sessionSignal,mode,id)});
    }:undefined} sessionRoute={routeAward(sessionSignal).pinned} failed={!!error} refresh={refresh} session={<footer className="st-session">
      <Link className="aero-button" to="/profile?classic=1">Konto &amp; Datenschutz</Link>
      <small>{routeAward(sessionSignal).earned?'Inkl. 50 XP für diese Sitzung':'Privater Fortschritt · Geladene Läufe'}</small>
      <button onClick={logout} disabled={leaving}><LogOut size={18}/> Abmelden</button>
      {failed&&<p role="alert">Abmeldung fehlgeschlagen. Verbindung prüfen.</p>}
    </footer>}/>;
}
