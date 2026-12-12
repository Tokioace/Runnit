import { useId } from 'react';
import { choices, type Look } from './settings';
import Mascot, { type CoachName } from './Mascot';
import Runner from './Runner';

// Intro-only side view. Each joint rotates around a fixed pivot. Paired
// limbs are half a stride apart and the upper arms counter the near knee.
export default function Sprinter({ athlete }: { athlete: CoachName | Look }) {
  const id = useId();
  const look = typeof athlete === 'string' ? null : athlete;
  const skin = look ? choices.skin[look.skin] : athlete === 'Zak' ? '#ef9d55' : '#d97b38';
  const trim = look ? choices.accent[look.accent] : athlete === 'Zak' ? '#00dcff' : '#fc28d5';
  const cloth = look ? choices.fabric[look.fabric] : '#151d37';
  const paint = (key: string) => 'url(#' + id + key + ')';
  const top = paint('top'), leg = paint(look?.legs === 1 ? 'skin' : 'dark');
  const suit = paint(look?.top === 0 ? 'top' : 'skin');
  function arm(far: boolean) {
    return <g className={'stride-arm' + (far ? ' stride-far' : '')}>
      <path d="M111 74 Q113 63 129 69 Q138 74 134 87 L128 112 Q122 123 113 113 L110 93Z" fill={suit}/>
      {look?.top !== 1 && <>
        <path d="M110 76 Q112 59 129 66 Q139 70 135 86 L132 95 110 93Z" fill={top}/>
        <path d="M111 87 134 89 132 95 110 93Z" fill={trim} stroke="none"/>
        <path d="M116 85 118 72 H130 L132 76 126 79 129 85 H124 L121 78 127 76 H121 L120 85Z" fill="white" stroke="none"/>
      </>}
      <path d="M113 108 Q123 95 138 100 L156 98 157 108 129 117 Q113 123 113 108Z" fill={suit}/>
      <path d="M145 99 154 97 158 109 148 112Z M156 98 161 94 171 95 172 103 164 108 158 108Z" fill={top}/>
      <path d="M150 98 153 110" stroke={trim} strokeWidth="3"/>
    </g>;
  }
  function foot(far: boolean) {
    return <g className={'stride-leg' + (far ? ' stride-far' : '')}>
      <path d="M84 139 Q76 119 101 118 Q116 120 117 140 L109 184 90 184Z" fill={leg}/>
      <path d="M81 134 Q93 112 114 126 L116 155 85 163Z" fill={top}/>
      <path d="M85 145 92 156 115 148 115 155 86 162Z" fill={trim} stroke="none"/>
      <g className="stride-shin">
        <path d="M90 180 Q98 168 109 181 L106 226 95 228 Q94 211 88 199Z" fill={leg}/>
        <path d="M96 214 106 212 107 224 94 227Z" fill="#eaffff"/>
        <path d="M92 222 103 225 109 221 121 229 133 232 135 239 91 239Z" fill={look?.shoes === 1 ? top : '#d8edff'}/>
        <path d="M92 230 104 233 119 228 110 234 135 235 135 239 91 239Z" fill={trim} strokeWidth="1"/>
      </g>
    </g>;
  }
  return <svg className="stride" viewBox="0 0 220 252" aria-hidden="true" stroke="#041733" strokeWidth="2"
    strokeLinejoin="round">
    <defs>
      {Object.entries({ skin, top: cloth, dark: '#344967' }).map(([key, color]) =>
        <linearGradient id={id + key} key={key} x2=".95" y2=".1">
          <stop stopColor="#0d1931" /><stop offset=".17" stopColor={color}/>
          <stop offset=".55" stopColor={color}/><stop offset="1" stopColor="#080e22"/>
        </linearGradient>)}
    </defs>
    <g className="stride-bob">
      {arm(true)}{foot(true)}
      <path d="M83 125 97 82 Q106 55 131 57 L148 70 Q151 88 139 99 L114 136Z" fill={top}/>
      <path d="M99 81 110 102 139 97 134 104 104 109 88 124Z" fill={trim} stroke="none"/>
      <path d="M118 52 136 38 151 55 134 69 113 68Z" fill={skin}/>
      <svg x="100" y="0" width="79" height="65" transform="rotate(19 137 41)">
        {typeof athlete === 'string' ? <Mascot name={athlete} head/> : <Runner look={athlete} head/>}
      </svg>
      {foot(false)}{arm(false)}
    </g>
  </svg>;
}
