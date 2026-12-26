import './crest.css';

// A racing monogram from the visible nickname only. The runner's private
// wardrobe, account id and location never enter another player's artwork.
function monogram(name: string) {
  const tokens = name.normalize().match(/[\p{L}\p{N}]+/gu) ?? [];
  const first = Array.from(tokens[0] ?? 'R');
  const second = tokens[1]
    ? Array.from(tokens[1])[0]
    : first.slice(1).find(c => /\p{Lu}/u.test(c)) ?? (first.length > 1 ? first[first.length-1] : '');
  return Array.from((first[0] + second).toUpperCase()).slice(0, 2).join('');
}

export default function RaceCrest({ name, className }: {name:string;className?:string}) {
  const letters = monogram(name);
  const pair = Array.from(letters).length > 1;
  const tone = Array.from(name).reduce((sum,c) => sum + c.charCodeAt(0),0) % 5;
  return <span aria-hidden="true" className={'sr-crest ' + (className ?? '')} data-tone={tone}>
    <svg viewBox="0 0 100 100" focusable="false">
      <path d="M-5 77Q6 1 101 19Q20 21-5 90M4 86Q75 96 105 13Q93 100 4 86" fill="currentColor"/>
      <path d="M68 16l2-10 2 10 12 2-12 2-2 12-2-12-10-2z" fill="#fff"/>
      <g transform="skewX(-19) translate(50 81)" fill="currentColor">
        <path d="M0 0h8v7H0zm16 0h8v7h-8zm16 0h8v7h-8zm-24 7h8v7H8zm16 0h8v7h-8z"/>
      </g>
      <text x="49" y="69" transform="rotate(-8 50 50)" textAnchor="middle"
        fontSize={pair ? 52 : 68}
        textLength={pair && /[WM]|[^A-Z0-9]/.test(letters) ? 76 : undefined} lengthAdjust="spacingAndGlyphs">{letters}</text>
    </svg>
  </span>;
}
