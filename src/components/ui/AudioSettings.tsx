import { type ReactNode, useState } from 'react';
import { getMusicPreferences, setMusicPreferences } from '../../lib/backgroundMusic';
import { getEffectsVolume, setEffectsVolume } from '../../lib/arcadeRaceAudio';

export default function AudioSettings({track}: {track?:ReactNode} = {}) {
  const [music, setMusic] = useState(getMusicPreferences);
  const [effects, setEffects] = useState(getEffectsVolume);
  const update = (next: typeof music) => { setMusic(next); setMusicPreferences(next); };
  return <div className="rp-modal-form">
    <label className="rp-privacy-switch">{track??<span>Sound · Hintergrundmusik {music.enabled ? 'ON' : 'OFF'}</span>}
      <input type="checkbox" aria-label="Hintergrundmusik" checked={music.enabled} onChange={event => update({ ...music, enabled: event.currentTarget.checked })} />
    </label>
    {music.enabled && <label>Musiklautstärke · {Math.round(music.volume * 100)} %
      <input aria-label="Musiklautstärke" type="range" min="0" max="100" step="1" value={Math.round(music.volume * 100)}
        onChange={event => update({ ...music, volume: Number(event.currentTarget.value) / 100 })} />
    </label>}
    <label>Rennsignale · {Math.round(effects * 100)} %
      <input aria-label="Rennsignale" type="range" min="0" max="100" value={Math.round(effects * 100)}
        onChange={event => { const value = Number(event.currentTarget.value) / 100; setEffects(value); setEffectsVolume(value); }} />
    </label>
  </div>;
}
