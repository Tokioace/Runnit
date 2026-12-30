import { useId } from 'react';

// The light fans converge at the track horizon behind the winner.
export function PodiumSky() {
  const id=useId();
  return <svg className="podium-sky" viewBox="0 0 400 230" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id={id+'-sun'} x2="0" y2="1">
        <stop stopColor="#ebffff" stopOpacity="0"/>
        <stop offset=".74" stopColor="#fffbb5" stopOpacity=".93"/>
        <stop offset="1" stopColor="#ffba35" stopOpacity=".05"/>
      </linearGradient>
    </defs>
    <g className="podium-rays" fill={'url(#'+id+'-sun)'}>
      <path d="M200 178L154 0H212ZM200 178L229 0H257Z" opacity=".66"/>
      <path d="M200 178L66 0H102ZM200 178L270 0H314ZM200 178L400 68V90ZM200 178L0 83V67Z" opacity=".58"/>
      <path d="M200 178L127 0H130ZM200 178L360 0H371ZM200 178L10 0H19Z"/>
    </g>
    <g fill="none" stroke="#fff">
      <path d="M-5 15Q197 94 405 12" opacity=".38" strokeWidth="1.6"/>
      <path d="M-5 20Q197 96 405 17" opacity=".75"/>
    </g>
  </svg>;
}

// A short reflective lip and a separate illuminated rail give each step
// a flat landing surface without scaling the runner or the nameplate.
export function PodiumDeck(){
  const id=useId();
  return <svg className="podium-deck" viewBox="0 0 140 32" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id={id+'-glass'} x2="0" y2="1">
        <stop stopColor="var(--shade)"/><stop offset=".18" stopColor="var(--metal)"/>
        <stop offset=".28" stopColor="#fff"/><stop offset=".75" stopColor="var(--glint)"/>
        <stop offset="1" stopColor="var(--shade)"/>
      </linearGradient>
      <linearGradient id={id+'-edge'}>
        <stop stopColor="var(--shade)"/><stop offset=".13" stopColor="#fff"/>
        <stop offset=".33" stopColor="var(--metal)"/><stop offset=".7" stopColor="var(--glint)"/>
        <stop offset=".95" stopColor="var(--metal)"/><stop offset="1" stopColor="var(--shade)"/>
      </linearGradient>
    </defs>
    <path d="M1 15Q2 12 70 11T139 15V24C135 34 5 34 1 24Z" fill="#041630"/>
    <path d="M1 14H139V21C132 31 8 31 1 21Z" fill={'url(#'+id+'-edge)'}/>
    <path d="M1 14H139V18C132 28 8 28 1 18Z" fill="#183457"/>
    <path d="M1 14L11 5C17-1 123-1 129 5L139 14C138 25 2 25 1 14Z"
      fill={'url(#'+id+'-glass)'} stroke="var(--glint)" strokeWidth="1.2"/>
    <ellipse cx="70" cy="11.5" rx="50" ry="7" fill="var(--shade)" stroke="#fff" strokeWidth="1.6"/>
    <ellipse cx="70" cy="11.5" rx="45" ry="5.6" fill="var(--metal)"/>
    <path d="M8 15Q70 29 132 15" fill="none" stroke="#fff" strokeWidth="1.4"/>
    <path d="M17 11L19 17L31 19L19 21L17 28L15 21L5 19L15 17Z" fill="#fff"/>
  </svg>;
}

export function Laurel(){
  return <svg className="podium-laurel" viewBox="0 0 26 24" fill="currentColor" aria-hidden="true">
    <path d="M24 23Q7 21 5 8Q1 7 2 0Q8 2 6 8Q7 9 7 11Q8 5 14 5Q14 11 8 12Q9 14 11 16Q11 10 17 10Q17 15 12 17L16 19Q15 14 21 13Q22 18 18 20L25 22Z"/>
    <path d="M7 14Q1 14 0 7Q5 8 7 14M12 19Q5 20 3 14Q10 14 12 19M19 22Q12 26 9 20Q13 19 19 22"/>
  </svg>;
}
