import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Shirt } from 'lucide-react';
import { devicePodiumLook, requestPodiumLook, type PodiumChange } from '../db/podiumConsent';
import { pendingConsentWrite } from '../lib/rankingPrivacy';
import { supabase } from '../lib/supabaseClient';
import Runner, { useSavedOutfit } from '../street/motion/Runner';
import { matchesArt, type Look } from '../street/motion/settings';

type Props={
  userId:string;session:AbortSignal;beginAccountMutation:()=>()=>void;
  setBusy:(busy:boolean)=>void;reload:()=>void;
};
type State={phase:'reading'|'saving'|'unknown'}|{phase:'ready';shared?:Look};

// Mounted only for confirmed public results. A change to that consent
// retires the screen before the next verification starts.
export default function PodiumConsent({userId,session,beginAccountMutation,setBusy,reload}:Props) {
  const [state,show]=useState<State>({phase:'reading'});
  const active=useRef<AbortSignal>();
  const {saved}=useSavedOutfit(userId);
  const local=saved && matchesArt(saved,devicePodiumLook(userId),null)?saved:undefined;
  useLayoutEffect(()=>{
    const controller=new AbortController();
    const screen=active.current=controller.signal;
    const retire=()=>controller.abort();
    session.addEventListener('abort',retire,{once:true});
    show({phase:'reading'});
    void requestPodiumLook(supabase,{userId,session,screen,assertCurrent:visible},{action:'read'}).then(
      shared=>{if(!screen.aborted)show({phase:'ready',shared});},
      ()=>{if(!screen.aborted)show({phase:'unknown'});}
    );
    return ()=>{
      session.removeEventListener('abort',retire);
      retire();
      active.current=undefined;
      setBusy(false);
    };
  },[userId,session,setBusy]);

  async function change(command:PodiumChange) {
    const screen=active.current;
    if (!screen || screen.aborted || session.aborted || state.phase!=='ready' || pendingConsentWrite(session)) return;
    show({phase:'saving'});
    setBusy(true);
    try {
      const verify=beginAccountMutation();
      const shared=await requestPodiumLook(supabase,{userId,session,screen,assertCurrent:()=>{visible();verify();}},command);
      if (!screen.aborted) show({phase:'ready',shared});
    } catch {
      if (!screen.aborted) show({phase:'unknown'});
    } finally {
      if (!screen.aborted) setBusy(false);
    }
  }
  if (session.aborted) return null;
  const shared=state.phase==='ready'?state.shared:undefined;
  const same=!!local && matchesArt(local,shared,null);
  return <section aria-labelledby="podium-consent-title" style={{display:'grid',gap:10,borderTop:'1px solid #abeaff52',paddingTop:14}}>
    <h2 className="aero-title" id="podium-consent-title"><Shirt aria-hidden size={22}/> Dein Podest-Look</h2>
    <p>Zeige deinen gespeicherten Look öffentlich, wenn du in den Top 3 bist. Die Freigabe gilt für alle Distanzen. Spätere Änderungen bleiben privat.</p>
    {state.phase==='unknown'?<>
      <p role="alert">Look-Freigabe unklar. Prüfe den Stand vor einer weiteren Änderung.</p>
      <button type="button" className="aero-button" onClick={reload}>Stand prüfen</button>
    </>:<strong role="status">{state.phase==='reading'?'Freigabe wird geprüft …':state.phase==='saving'?'Änderung wird geprüft …':
      !shared?'Kein Look freigegeben':same?'Gespeicherter Look freigegeben':'Andere Momentaufnahme freigegeben'}</strong>}
    {state.phase==='ready' && <>
      {shared && <button type="button" className="aero-button" onClick={()=>change({action:'remove'})}>Look-Freigabe widerrufen</button>}
      {!local?<Link className="aero-button" to="/runner">Look im Creator speichern</Link>:!same &&
        <button type="button" className="aero-button" onClick={()=>change({action:'share',look:local})}>
          <span style={{width:42,flex:'0 0 42px'}} aria-hidden><Runner userId={userId} head/></span>
          {shared?'Durch gespeicherten Look ersetzen':'Gespeicherten Look freigeben'}
        </button>}
    </>}
  </section>;
}

function visible() {
  if (document.visibilityState!=='visible') throw Error('Freigaben geschlossen.');
}
