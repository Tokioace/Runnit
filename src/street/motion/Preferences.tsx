import { cityMode } from '../city/mode';
import { toggleButtons, buttonsEnabled, timbres, chooseStyle, buttonStyle } from './interfaceSound';
import { Clapperboard, GraduationCap, Headphones } from 'lucide-react';
import { announcerEnabled, audition, toggleAnnouncer, type Call } from './announcer';
import { entrance, prepareFans } from './openingAudio';
import { lobbyPosition } from '../../lib/backgroundMusic';
import { getEffectsVolume } from '../../lib/arcadeRaceAudio';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import AudioSettings from '../../components/ui/AudioSettings';
import Mascot from './Mascot';
import { useCoachSettings } from './useCoachSettings';
import { readPref, writePref, type Identity } from './settings';
import './motion.css';

const checks = [
  ['logo','RUNNIT!'], ['fans','Fankurve'], ['race',"Let’s race!"], ['countdown','Ready, Set, Go!'],
  ['win','You win!'], ['loss','Maybe next time!'], ['record','New personal best!'], ['finish','Finish!'],
] as const;
function Announcer() {
  const [active,enable]=useState(announcerEnabled);
  const [notice,warn]=useState('');
  const stop=useRef<()=>void>();
  useEffect(()=>()=>stop.current?.(),[]);
  function play(clip:Call|'countdown'|'fans'){
    stop.current?.();
    stop.current=clip==='fans'?entrance():audition(clip);
    warn(stop.current?'':getEffectsVolume()?'Audio nicht verfügbar.':'Dreh die Rennsignale etwas auf.');
  }
  return <>
    <label>Arcade-Stimme · EN
      <input type="checkbox" checked={active} onChange={event=>{
        const next=event.currentTarget.checked;
        if(!next)stop.current?.();
        enable(next);
        warn(toggleAnnouncer(next)?'':'Nur für diese Sitzung geändert.');
      }}/>
    </label>
    {active&&<details className="run-soundcheck" onToggle={event=>{if(event.currentTarget.open)prepareFans();else stop.current?.();}}>
      <summary>Soundcheck</summary>
      <div>{checks.map(([key,title])=><button type="button" className="aero-button" key={key} data-quiet
        lang={key==='fans'?'de':'en'} onClick={()=>play(key)}>{title}</button>)}</div>
    </details>}
    {notice&&<p role="status">{notice}</p>}
  </>;
}

function Deck(){
  const [position,set]=useState(lobbyPosition);
  useEffect(()=>{
    const timer=setInterval(()=>{if(!document.hidden)set(lobbyPosition())},500);
    return ()=>clearInterval(timer);
  },[]);
  return <span className="run-disc" data-spinning={position.running}>
    <i aria-hidden/>
    <span><b>Murr Rush</b><small>RUNNIT · 128 BPM · {position.running?'0:'+String(position.second%60).padStart(2,'0'):'Lobby'}</small></span>
  </span>;
}

function Controls({ userId }: Identity) {
  const [preview,setPreview]=useState(()=>readPref(userId,'chatPreview')==='on');
  const [failed,showError]=useState(false);
  const [style,select]=useState(buttonStyle);
  const [buttons,setButtons]=useState(buttonsEnabled);
  const [bends, enableBends] = useState(() => readPref(userId, 'bends') === 'on');
  const { coach, audio, haptic, hapticLabel, notice, store, chooseCoach, toggleAudio, toggleHaptics } = useCoachSettings(userId);
  return <><section className="aero-glass run-prefs" aria-label="Coach und Sound">
    <h2 className="aero-title"><Headphones aria-hidden /> Coach und Sound</h2>
    <div role="group" aria-label="Coach auswählen" className="run-names">
      {(['Zak', 'Zoe'] as const).map(name => <button key={name} type="button" aria-pressed={name === coach}
        aria-label={name} onClick={() => chooseCoach(name)}>
        <Mascot name={name}/>{name}
      </button>)}
    </div>
    <label>Audio-Coach
      <input type="checkbox" checked={audio} onChange={toggleAudio}/>
    </label>
    {audio && <p>{coach} begleitet dich im Tutorial und auf Street Routes. Die Arcade-Stimme kannst du separat einstellen.</p>}
    {audio && <>
      <label>Kurven ansagen
        <input type="checkbox" checked={bends} onChange={() => {
          if (store('bends', bends ? 'off' : 'on')) enableBends(!bends);
        }}/>
      </label>
      {bends && <p>Nur deutliche Kurven aus deiner Street Route. Prüfe den Weg und den Verkehr selbst.</p>}
    </>}
    {hapticLabel &&
      <label>{hapticLabel}<input type="checkbox" checked={haptic} onChange={toggleHaptics}/></label>}
    {notice && <p role="alert">{notice}</p>}
    <AudioSettings track={<Deck/>} />
    <label>Menüsounds
      <input type="checkbox" data-quiet checked={buttons} onChange={event=>{
        setButtons(event.currentTarget.checked);toggleButtons(event.currentTarget.checked);
      }}/>
    </label>
    {buttons&&<div className="run-timbres" role="group" aria-label="Menüklang">
      {timbres.map(name=><button type="button" className="aero-button" key={name}
        aria-pressed={name===style} data-quiet onClick={()=>{chooseStyle(name);select(name)}}>
        {name}
      </button>)}
    </div>}
    <Announcer />
    <div className="run-replay">
      {cityMode?<Link to="/map" className="aero-button">Demo-Karte</Link>:<Link to="/coach" className="aero-button"><GraduationCap size={19} aria-hidden/> Tutorial</Link>}
      <Link to="/intro" className="aero-button"><Clapperboard size={19} aria-hidden/> Intro</Link>
    </div>
  </section>
    {userId && !cityMode && <section className="aero-glass run-chat-prefs" aria-label="Chat">
      <label>Chat-Vorschau
        <input type="checkbox" checked={preview} onChange={event=>{
          const next=event.currentTarget.checked;
          const saved=writePref(userId,'chatPreview',next?'on':'off');
          showError(!saved);
          if(saved)setPreview(next);
        }}/>
      </label>
      <p>Zeigt den Anfang einer neuen Nachricht kurz in der App. Ohne Vorschau siehst du nur die Anzahl.</p>
      {failed && <p role="alert">Die Einstellung konnte nicht gespeichert werden.</p>}
    </section>}
  </>;
}

export default function Preferences({ userId }: Identity) {
  return <Controls key={userId} userId={userId} />;
}
