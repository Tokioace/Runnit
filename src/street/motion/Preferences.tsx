import { Clapperboard, GraduationCap, Headphones } from 'lucide-react';
import { Link } from 'react-router-dom';
import AudioSettings from '../../components/ui/AudioSettings';
import Mascot from './Mascot';
import { useCoachSettings } from './useCoachSettings';
import type { Identity } from './settings';
import './motion.css';

function Controls({ userId }: Identity) {
  const { coach, audio, haptic, voices, notice, chooseCoach, toggleAudio, toggleHaptics } = useCoachSettings(userId);
  return <section className="aero-glass run-prefs" aria-label="Coach und Sound">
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
    {audio && <p>{voices ? 'Lokale Gerätestimme für Tutorial und Streckenhinweise.' :
      'Keine deutsche Gerätestimme verfügbar. Die Hinweise im Tutorial bleiben lesbar.'} Im Sprint hörst du kurze Töne.</p>}
    {typeof navigator.vibrate === 'function' &&
      <label>Haptik beim Rennen<input type="checkbox" checked={haptic} onChange={toggleHaptics}/></label>}
    {notice && <p role="alert">{notice}</p>}
    <AudioSettings />
    <div className="run-replay">
      <Link to="/coach" className="aero-button"><GraduationCap size={19} aria-hidden/> Tutorial</Link>
      <Link to="/intro" className="aero-button"><Clapperboard size={19} aria-hidden/> Intro</Link>
    </div>
  </section>;
}

export default function Preferences({ userId }: Identity) {
  return <Controls key={userId} userId={userId} />;
}
