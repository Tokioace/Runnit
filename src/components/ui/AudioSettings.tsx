import { useState } from 'react';
import { getMusicPreferences, setMusicPreferences } from '../../lib/backgroundMusic';
import { getEffectsVolume, setEffectsVolume } from '../../lib/arcadeRaceAudio';

export default function AudioSettings() {
  const [music, setMusic] = useState(getMusicPreferences);
  const [effects, setEffects] = useState(getEffectsVolume);
  const update = (next: typeof music) => { setMusic(next); setMusicPreferences(next); };
  return <div className="rp-modal-form">
    <label className="rp-privacy-switch"><span>Hintergrundmusik</span>
      <input type="checkbox" checked={music.enabled} onChange={event => update({ ...music, enabled: event.currentTarget.checked })} />
    </label>
    <label>Musiklautstärke · {Math.round(music.volume * 100)} %
      <input aria-label="Musiklautstärke" type="range" min="0" max="100" value={Math.round(music.volume * 100)}
        onChange={event => update({ ...music, volume: Number(event.currentTarget.value) / 100 })} />
    </label>
    <label>Rennsignale · {Math.round(effects * 100)} %
      <input aria-label="Rennsignale" type="range" min="0" max="100" value={Math.round(effects * 100)}
        onChange={event => { const value = Number(event.currentTarget.value) / 100; setEffects(value); setEffectsVolume(value); }} />
    </label>
  </div>;
}
