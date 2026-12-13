import { useId, useLayoutEffect, useRef } from 'react';
import { choices, type Look } from './settings';
import type { CoachName } from './Mascot';
import { filmPose } from './introPose';

export type Rig = SVGSVGElement;
// The entire shot is driven by one animation frame. Keep the 3 figures and
// the moving track on the same display clock without React updates per frame.
export function animateSprinter(rig: Rig, phase: number, ready: number, lean: number) {
  const pose = filmPose(phase,ready,lean);
  const joint = (node:Element, transform:string) => node.setAttribute('transform',transform);
  const rotate = (angle:number) => 'rotate('+angle.toFixed(2)+')';
  const base = rig.lastElementChild!;
  joint(base,'translate(180 '+pose.y.toFixed(2)+')');
  const [backArm,backLeg,body,frontLeg,frontArm] = Array.from(base.children);
  joint(body,rotate(pose.tilt));
  const head = body.lastElementChild!;
  joint(head, 'translate(8 -111) '+rotate(pose.nod-pose.tilt));
  if(head.firstElementChild?.localName==='path'){
    joint(head.firstElementChild, 'rotate('+(-11 + Math.sin(4*Math.PI*phase)*4).toFixed(2)+' -7 -41)');
  }
  [frontLeg,backLeg].forEach((leg,n)=>{
    const l = n ? pose.far : pose.near, arm = n ? backArm : frontArm;
    const shin=leg.lastElementChild!, lower=arm.lastElementChild!;
    joint(leg,rotate(l.hip));
    joint(shin,'translate(0 91) '+rotate(l.knee-l.hip));
    joint(shin.lastElementChild!,'translate(0 86) '+rotate(l.foot-l.knee));
    joint(arm,'translate('+pose.shoulderX.toFixed(2)+' '+pose.shoulderY.toFixed(2)+') '+rotate(l.shoulder));
    joint(lower,'translate(0 61) '+rotate(l.elbow-l.shoulder));
  });
}

export default function Sprinter({ athlete }: { athlete: CoachName | Look }) {
  const ref = useRef<Rig>(null);
  useLayoutEffect(()=>{ if(ref.current) animateSprinter(ref.current,.08,1,0) },[]);
  const id = useId();
  const look = typeof athlete === 'string' ? null : athlete;
  const zoe = athlete === 'Zoe';
  const skin = look ? choices.skin[look.skin] : zoe ? '#cf6b37' : '#f09659';
  const trim = look ? choices.accent[look.accent] : zoe ? '#fa23d8' : '#00cfff';
  const cloth = look ? choices.fabric[look.fabric] : '#151834';
  const paint = (key:string) => 'url(#'+id+key+')';
  const jacket = paint('top'), leg = paint(look?.legs===1||zoe ? 'skin' : 'dark');
  const sleeve = paint(look?.top===0||zoe ? 'top' : 'skin');
  const R = <path fill="#fff" stroke="none" d="M-10 -6H4Q15 -5 5 1L11 7H4L-3 -1H2Q7 -3 3 -3H-11ZM-7 -1H-2L-5 7H-11Z"/>;
  const white = '#edfeff';
  function arm(far:boolean) {
    return <g opacity={far ? .94 : 1}>
      <path d="M-16 0 Q-17-16-3-18 17-21 17 4Q15 16 17 28 16 44 12 49L11 61 Q2 75-10 65L-14 40-12 21Z" fill={sleeve}/>
      <path d="M-13 22L5 27Q2 40-9 49L-12 47-5 60-10 63Z" fill="#060d2a" opacity=".54" stroke="none"/>
      <path d="M13 21Q18 38 8 45L12 33Z" fill={white} opacity=".68" stroke="none"/>
      {look?.top!==1 && <>
        <path d="M-17 1Q-19-19 1-19 16-18 18-1L22 18 18 22 21 29 1 32-19 29-19 21-16 17Z" fill={jacket}/>
        <path d="M-17 14L-5 21 14 14 0 23-19 25Z" fill={trim} stroke="none"/>
        <path d="M-16-3Q-7-25 11-13L-3-7Z" fill="#a0dcff" opacity=".58" stroke="none"/>
        <path d="M1 22L18 17 16 20Z M-17 24L3 25-16 27Z" fill="#a8e8ff" stroke="none"/>
        <g transform="translate(0 6) scale(.93)">{R}</g>
      </>}
      <g>
        <path d="M-11 0Q-10-12 4-9 17-5 14 17L9 46-8 45-13 21Z" fill={sleeve}/>
        <path d="M-12 5Q-6 28 6 36L-7 39-12 20Z" fill="#091337" opacity=".65" stroke="none"/>
        <path d="M8-4Q16 3 10 16L7 28Z" fill={white} opacity=".66" stroke="none"/>
        <path d="M-11 34L10 36 11 49 15 56 10 74-8 73-16 60-10 46Z" fill={paint('dark')}/>
        <path d="M-12 38L9 40 10 44-12 43Z M-9 51L7 53 11 60-9 57Z" stroke="none" fill={trim}/>
        <path d="M-12 67L-12 62-4 60 11 67 9 75-6 75Z" fill={paint('skin')}/>
        <path d="M-11 64L-2 68M-7 71L-2 67M0 74L4 69M9 73L11 68" fill="none" stroke="#432032"/>
        <path d="M-9 32L8 35" stroke={white} strokeWidth="2"/>
      </g>
    </g>;
  }
  function foot(far:boolean) {
    return <g opacity={far ? .94 : 1}>
      <path d="M-24-4Q-20-26 8-20 25-14 25 14Q28 40 19 58L14 95Q-4 106-12 95L-16 62-22 44Z" fill={leg}/>
      <path d="M-14 47Q-4 64 2 88L-9 91Z" stroke="none" fill="#061a37" opacity=".58"/>
      <path d="M18 45Q26 57 9 83Z" stroke="none" fill="#eaffff" opacity=".56"/>
      <path d="M-24-8L-11-18 16-18Q27-13 30 18L28 26 32 39 29 44 30 52-24 56-23 42-29 34-25 21Q-31 6-24-8" fill={jacket}/>
      <path d="M-21-9Q-19 9-9 24L-1 35 24 11 14 38-20 44Z" fill="#050c22" opacity=".58" stroke="none"/>
      <path d="M-19-13L-8-16-8 23 0 38 25 36 0 44-16 30Z" fill={trim} stroke="none"/>
      <path d="M-14 7L-8 17-4 28 9 29-7 31Z M-23 48L30 44 29 48-23 52Z" fill={white} stroke="none"/>
      <path d="M19-8L27 17 16 12Z" fill={white} stroke="none" opacity=".62"/>
      <g transform="translate(11 22) scale(.8)">{R}</g>
      <g>
        <path d="M-11 0Q-10-10 5-9 16-7 14 7L10 28 7 87-10 86-12 64-19 35Q-20 22-12 16Z" fill={leg}/>
        <path d="M-13 9L-4 23-10 43-7 75-17 30Z" fill="#050d2d" stroke="none" opacity=".7"/>
        <path d="M7 5L13 2 6 50 0 70Z" fill={white} stroke="none" opacity=".5"/>
        <path d="M-15 58L10 55 9 83-12 85Z" fill={paint('boot')}/>
        <path d="M-13 63L9 61" stroke={trim} strokeWidth="4"/>
        <g transform="translate(-2 72) scale(.6)" fill="#091737">{R}</g>
        <g>
          <path d="M-14-6L-7-10 3-5 11-11 23-2 36 2Q48 3 43 12L27 16 1 14-14 16Z" fill={paint('boot')}/>
          <path d="M-12-5L0 0 15-6 9 4 25 4 13 9-6 9Z" fill={paint('dark')} stroke="none"/>
          <path d="M-15 9L2 11 19 9 29 10 44 6 43 12 27 16 1 14-14 16Z" fill={trim}/>
          <path d="M12-6L19-9M16-3L23-6M21 0L27-2" stroke="#183451" strokeWidth="2.4"/>
          <path d="M-7 3L5 4-1 8Z" fill={trim} stroke="none"/>
        </g>
      </g>
    </g>;
  }
  return <svg ref={ref} className="stride" viewBox="0 0 400 400" aria-hidden="true" stroke="#091634" strokeWidth="1.8" strokeLinejoin="round">
    <defs>
      {Object.entries({skin,top:cloth,dark:'#29355a',boot:look?.shoes===1?cloth:'#f1f8ff'}).map(([key,color])=>
        <linearGradient id={id+key} key={key} x2=".95" y2=".15">
          <stop stopColor="#52cfff"/><stop offset=".08" stopColor="#08102b"/>
          <stop offset=".28" stopColor="#17203a"/><stop offset=".31" stopColor={color}/>
          <stop offset=".72" stopColor={color}/><stop offset=".93" stopColor={color}/>
          <stop offset="1" stopColor="#c4faff"/>
        </linearGradient>)}
    </defs>
    <g>
      {arm(true)}{foot(true)}
      <g>
        <path d="M-13-115L-14-130 19-128 25-96 1-84Z" fill={paint('skin')}/>
        <path d="M-26 0L-29-8-23-18-27-23-20-33-29-73Q-36-102-20-110L7-115 30-102Q45-78 27-54L22-26 29-19 24-15 28-2 8 4Z" fill={jacket}/>
        <path d="M-19-102L-3-77-5-51 8-34-11-43-13-18-26-6-21-28-28-65Z" fill="#060d24" opacity=".8" stroke="none"/>
        <path d="M-29-78L-19-56 17-45 33-62 23-33-13-40-23-37Z" stroke="none" fill={trim}/>
        <path d="M-22-47L18-39-5-37Z M2-16L20-26 26-19Z M-23-14L1-20-16-9Z" fill="#a6e2fc" stroke="none"/>
        <path d="M27-101Q41-89 35-77L21-96Z M23-30L27-20 22-22Z" fill={white} stroke="none"/>
        {look?.top!==1 && <>
          <path d="M22-109Q-4-115-10-120-46-129-55-107L-34-104-44-99Q-29-91-6-103Z" fill={jacket}/>
          <path d="M-53-109Q-49-121-26-121L7-113-31-114Z" fill={trim} stroke="none"/>
          <path d="M23-99L35-83 25-62 20-30" fill="none" stroke="#cfdef3" strokeWidth="1"/>
        </>}
        <g>
          {zoe && <path d="M-1-52Q-52-54-78-25T-124-2M-4-42Q-55-41-68-18T-112 12M-7-35Q-46-32-53-15T-100 23" fill="none" stroke="#391627" strokeWidth="7" strokeDasharray="5 .5"/>}
          <path fill={paint('skin')} d="M-11-3L-10-18Q-28-50-1-56Q23-56 24-35L30-24L25-22L20-10L10-11L7-1Z"/>
          <path fill={look?choices.tint[look.tint]:'#160e24'} d={zoe||look?.hair===2
            ? 'M-19-17Q-44-44-25-57Q7-79 22-48L-3-39Z'
            : 'M-15-16L-29-28L-20-30L-42-42L-27-43L-39-55L-19-52L-30-67L-12-58L-12-70L-2-58L5-69L10-58L19-66L25-45L-1-35Z'} />
          {(!look||look.accessory===0)&&<path fill={trim} d="M-15-38L26-44L25-33L7-32Z"/>}
        </g>
      </g>
      {foot(false)}{arm(false)}
    </g>
  </svg>;
}
