import { useId, useMemo, useSyncExternalStore } from 'react';
import { choices, getLook, type Identity, type Look } from './settings';

let revision = 0;
function subscribe(repaint: () => void) {
  function changed() { ++revision; repaint(); }
  window.addEventListener('runnit:outfit', changed);
  window.addEventListener('storage', changed);
  return () => {
    window.removeEventListener('runnit:outfit', changed);
    window.removeEventListener('storage', changed);
  };
}
const snapshot = () => revision;

const hairstyles = [
  'M77 46 69 37 74 38 62 25 79 27 68 16 84 19 81 8 95 14 100 4 106 11 124 6 120 13 135 14 128 23 137 24 126 36 123 48 118 36 102 29 107 34 95 30 88 34 84 32Z',
  'M77 49 Q66 44 71 36Q60 30 70 23Q68 12 81 14Q86 5 96 10Q104 1 113 9Q125 4 126 17Q139 14 132 28Q139 38 123 47Q121 30 114 34Q109 38 104 31Q99 38 92 32Q84 36 82 31Z',
  'M77 49 C52 6 136 0 125 46L115 35 108 29 112 40 95 28 84 33Z',
  'M77 47 Q65 11 104 12 Q134 14 123 48L115 33 116 38 95 27 86 31 82 40 82 35Z',
  'M77 46 Q70 14 101 14 Q129 14 123 46L118 33 100 29 81 34Z',
];
const faces = [
  'M76 37Q83 10 119 27L123 39 120 59 106 72 97 71 79 60Z',
  'M77 36Q93 10 122 30C129 83 75 84 77 36',
  'M80 33Q94 11 119 29L120 55 110 69Q103 75 98 72L82 57Z',
];

type Props = Identity & { look?: Look; portrait?: boolean; head?: boolean; className?: string };
export default function Runner({ userId, look, portrait, head, className }: Props) {
  const change = useSyncExternalStore(subscribe, snapshot);
  const saved = useMemo(() => getLook(userId), [userId, change]);
  const kit = look ?? saved;
  const id = useId();
  const paint = (key: string) => 'url(#' + id + key + ')';
  const skin = choices.skin[kit.skin], hair = choices.tint[kit.tint];
  const base = choices.fabric[kit.fabric], trim = choices.accent[kit.accent];
  const scale = [.88, 1, 1.14][kit.build];
  return <svg viewBox={head ? '56 0 88 76' : portrait ? '43 0 114 111' : '0 0 200 431'} role="img"
    aria-label="Persönlicher Runner" className={className} strokeLinejoin="round">
    <defs>
      {Object.entries({ skin, hair, base, trim, dark: '#192a44', boot: kit.shoes === 1 ? base : '#cbe7ff' }).map(([key, color]) =>
        <linearGradient id={id + key} key={key} x1="0%" y1="0%" x2="95%" y2="35%">
          <stop stopColor="#0d1931" /><stop offset=".11" stopColor={color}/>
          <stop offset=".39" stopColor={color}/><stop offset=".98" stopColor="#0c1024"/>
        </linearGradient>)}
      <radialGradient id={id + 'face'} cx=".37" cy=".35" r=".75">
        <stop stopColor={skin}/><stop offset=".48" stopColor={skin}/>
        <stop offset=".97" stopColor="#2b192a"/>
      </radialGradient>
      <linearGradient id={id + 'lens'} x2=".22" y2="1">
        <stop stopColor="#090c29" /><stop offset=".33" stopColor="#109dff" />
        <stop offset=".47" stopColor="#e9fdff" /><stop offset=".58" stopColor={trim}/>
        <stop offset="1" stopColor="#0c2e69"/>
      </linearGradient>
    </defs>
    {kit.hair === 2 && <path d="M92 24Q56-20 50 68T20 127Q68 120 73 70T93 47Z" fill={paint('hair')}/>}
    <g transform={`translate(100 0) scale(${scale} 1) translate(-100 0)`} stroke="#101c37" strokeWidth="2">
      {!portrait && !head && <g>
        {[-1, 1].map(side => <g key={side} transform={`translate(100 0) scale(${side} 1)`}>
          <path d="M0 207L40 202C55 244 44 255 49 292C68 340 48 347 60 395L39 397C35 354 25 335 26 302L-4 224Z"
            fill={paint(kit.legs === 1 ? 'skin' : 'dark')}/>
          <path d="M47 283 50 292 31 301 29 293Z M51 316L44 364 42 326Z" fill={trim} stroke="none"/>
          <path d="M-1 186L37 181 49 213 47 228 57 262 14 274-1 222Z" fill={paint('base')}/>
          <path d="M28 202L42 210 54 255 19 269 18 261 42 252Z" fill={trim} stroke="none"/>
          {kit.legs === 2 && <>
            <path d="M38 207L56 235 54 264 60 280 51 292 60 311 60 355 65 364 59 384 36 383 29 364 31 352 21 302 12 259Z" fill={paint('dark')}/>
            <path d="M53 264 24 285 49 278 28 291 47 291 29 340 40 329 35 365 43 368Z" fill="#060c23" stroke="none"/>
            <path d="M48 241 51 261 19 272" fill="none" stroke={trim} strokeWidth="5"/>
          </>}
          <path d="M36 363L57 359 60 391 37 392Z" fill="#e1f4ff"/>
          <path d="M37 369L58 365" stroke={trim} strokeWidth="4"/>
          <path d="M34 387L48 391 56 382 74 398 86 401Q94 404 90 421L36 421 31 409Z" fill={paint('boot')}/>
          <path d="M31 406L51 411 66 406 90 414 92 420 34 422Z" fill="#d3f8ff"/>
          <path d="M36 395 50 402 67 397 50 407 37 402Z" fill={trim} strokeWidth="1"/>
          <path d="M55 390L49 396M59 394L54 399M65 396L59 401" stroke="#fff"/>
          {kit.shoes === 2 && <path d="M32 374L58 370 65 391 34 397Z" fill={paint('base')} stroke={trim}/>}
          {kit.shoes === 1 && <path d="M36 415L86 416" stroke={trim} strokeWidth="5"/>}
        </g>)}
        <path d="M65 186H135L142 219 120 238 101 230 80 239 58 217Z" fill={paint('base')} stroke="none"/>
        <path d="M64 195 104 214 136 193 119 215 107 217 103 236 96 218Z" fill="#081329" stroke="none"/>
      </g>}
      {[-1, 1].map(side => <g key={side} transform={`translate(100 0) scale(${side} 1)`}>
        <path d="M31 92Q61 75 65 128L70 150Q80 170 73 212L78 230 65 242 56 228 54 201 46 169 44 148 28 123Z"
          fill={paint(kit.top === 0 ? 'base' : 'skin')}/>
        {kit.top !== 1 && <path d="M33 87Q64 74 71 133L40 146Z" fill={paint('base')}/>}
        <path d="M63 125 65 147 51 156 66 156 54 177 69 168 66 205 70 208 74 181 73 162Z" fill="#090d22" opacity=".5" stroke="none"/>
        {kit.top === 0 && <path d="M49 89Q67 96 68 127L56 133 57 116Z M50 168L76 151 76 161 55 178Z" fill={trim} strokeWidth="1"/>}
        <path d="M56 202L74 198 75 213 57 217Z" fill={paint('dark')}/>
        <path d="M55 206L75 202" stroke={trim} strokeWidth="4"/>
        <path d="M56 217L74 214 81 229 76 241 66 243 60 237Z" fill={paint('dark')}/>
        <path d="M78 233L75 241M72 235L69 243M66 233L63 239" stroke="#8292a5" strokeWidth="1"/>
      </g>)}
      <path d="M84 55L116 56 116 78 134 88 97 114 72 85 85 78Z" fill={paint('skin')}/>
      <path d="M85 62 107 71 115 63 114 76 97 99 90 79Z" fill="#522939" stroke="none" opacity=".65"/>
      <path d="M51 88L79 77 99 97 120 77 147 87 143 129 131 166 138 194 104 200 62 194 69 165 56 122Z" fill={paint('base')}/>
      <path d="M59 105 93 164 83 138 126 147 92 151 68 127 73 158 89 161 73 165 106 178 66 177 82 190 104 196 136 189 129 177 119 181 128 156 137 132 116 159 84 128Z" fill="#070e26" opacity=".44" stroke="none"/>
      <path d="M58 127 74 157 93 172 76 163 73 181 62 191 69 163Z M140 124L126 158 109 173 128 163 132 185 138 192 131 165Z" fill={trim} strokeWidth="1"/>
      {kit.top === 0 && <>
        <path d="M84 72L56 64 48 79 71 103 92 114 101 98 106 115 150 81 142 62 117 74 101 98Z" fill={paint('dark')}/>
        <path d="M49 79 58 68 85 77 98 95 69 77Z M107 99L122 74 144 66 141 75 126 77Z" fill={trim} stroke="none"/>
        <path d="M83 100L80 140M117 103L119 140M100 101L100 193" stroke="#cfddff" fill="none"/>
      </>}
      <path d="M104 113H125L130 117 122 123 128 130H120L113 121 122 118H111L105 130H99Z"
        transform={kit.top ? 'translate(-14 1)' : 'translate(33 27) scale(.74)'} fill="white" stroke="none"/>
      <path d="M64 186Q96 198 135 186L137 197 61 197Z" fill={paint('dark')} />
      <path d="M74 43Q66 39 75 56L83 55M123 42Q133 40 123 56L116 55" fill={skin}/>
      <path d={faces[kit.face]} fill={paint('face')} strokeWidth="1.65"/>
      <path d="M81 35L89 30 113 31 119 35 112 34 114 37 96 34 85 43 90 53 99 57 87 55 81 48Z" fill="#441930" opacity=".34" stroke="none"/>
      <path d="M82 42 86 52 96 55 90 57 97 66 86 59Z M101 47 103 52 99 55Z" fill="#fff6dc" opacity=".37" stroke="none"/>
      <path d="M85 54 98 58 112 53 119 46 116 60 106 70 98 69Z" fill={skin} opacity=".53" stroke="none"/>
      <path d="M84 43 Q88 42 97 46 L95 49 89 49ZM106 46 Q112 42 118 42 L114 48 108 49Z" fill="white" strokeWidth="1"/>
      {[92,111].map(x => <g key={x}>
        <circle cx={x} cy="46" r="2.7" fill="#1e273b" strokeWidth=".7"/>
        <circle cx={x+.9} cy="45.5" r=".78" fill="white" stroke="none"/>
      </g>)}
      <path d="M83 40 90 39 97 44 88 41ZM106 44L113 38 119 38 113 40Z" fill={hair} strokeWidth="1"/>
      <path d="M102 47 106 54 102 56M96 62Q105 64 111 60" fill="none" strokeWidth="1.2"/>
      <path d="M95 62 100 61 108 62 100 63Z M99 65Q104 67 110 63L105 67 101 67Z" fill="#491832" opacity=".7" stroke="none"/>
      <path d={hairstyles[kit.hair]} fill={paint('hair')}/>
      {kit.hair === 0 && <>
        <path d="M78 20 93 22 107 17 102 22 123 15 107 25 112 28 98 24 90 28 81 26 89 25Z" fill="#eafaff" opacity=".25" stroke="none"/>
        <path d="M76 29 90 30 85 29 91 29 83 26 95 27 106 22 103 27 122 22 116 27 128 25 120 31 124 35 115 30 121 37 101 28 90 32 84 31 81 39Z" fill="#030f28" opacity=".55" stroke="none"/>
        <path d="M73 19 84 24 80 21 92 25 84 24ZM90 15 97 20 99 16 103 13 101 20 107 18 98 22Z M119 18 128 16 123 19 115 21Z" fill="#b5ecff" opacity=".44" stroke="none"/>
        <path d="M73 28 84 31 81 33 90 31M84 12 95 18M111 12 120 9" stroke="#96dfff" opacity=".74" strokeWidth=".65" fill="none"/>
      </>}
      {kit.accessory === 0 && <>
        <path d="M74 41Q98 32 126 38L122 49Q119 54 110 53L103 49 98 54Q84 57 80 49Z" fill={paint('lens')} strokeWidth="2.4"/>
        <path d="M78 42 82 48 83 44 88 52 95 50 99 45 97 51 88 53 84 51Z M106 47Q113 51 121 46L118 51 110 52Z" fill="#001e42" stroke="none" opacity=".58"/>
        <path d="M85 41 93 39 88 49 85 48Z M110 38H115L110 48 108 45Z M114 44 117 39 118 40Z" fill="#fff" opacity=".53" stroke="none"/>
        <path d="M77 41Q99 36 124 39" stroke="white" fill="none" strokeWidth="1.5"/>
      </>}
      {kit.accessory === 2 && <path d="M74 30Q95 25 126 28L124 36Q99 32 76 39Z" fill={paint('trim')}/>}
      {kit.accessory === 3 && <>
        <path d="M72 48C59 0 137-3 128 48" stroke={paint('dark')} strokeWidth="6" fill="none"/>
        <path d="M71 39V57M127 39V57" stroke={trim} strokeWidth="8"/>
      </>}
    </g>
  </svg>;
}
