import { useId, useLayoutEffect, useRef } from 'react';
import { choices, hasVisor, teamModel, type Look } from './settings';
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

export default function Sprinter({ athlete, replay=false }: { athlete: CoachName | Look; replay?: boolean }) {
  const ref = useRef<Rig>(null);
  useLayoutEffect(()=>{ if(ref.current) animateSprinter(ref.current,.08,1,0) },[]);
  const id = useId();
  const look = typeof athlete === 'string' ? null : athlete;
  const zoe = athlete === 'Zoe';
  const skin = look ? choices.skin[look.skin] : zoe ? '#cf6b37' : '#f09659';
  const trim = look ? choices.accent[look.accent] : zoe ? '#fa23d8' : '#00cfff';
  const cloth = look ? choices.fabric[look.fabric] : '#151834';
  // A modular replay borrows its visor colours from the Studio. Only
  // the team rig keeps Zak's or Zoe's visor after changing the accent.
  const modularReplay=replay&&!!look&&teamModel(look)===undefined;
  const teamVisor=!!look&&(replay ? hasVisor(look.accessory)&&!modularReplay
    : look.accessory===6||look.accessory===7);
  const paint = (key:string) => 'url(#'+id+key+')';
  const jersey=look?.top, pants=look?.legs, shoe=look?.shoes;
  const cut=modularReplay?pants:undefined;
  const exposed=pants===1||pants===3||pants===6;
  const jog=pants===2||pants===4;
  const long=jersey===0||jersey===5||jersey===6;
  const width=look?[.89,1,1.1][look.build]*(look.model?.91:1):1;
  const fit=width===1?undefined:'scale('+width+' 1)';
  const jacket=paint('top'), leg=paint(exposed||zoe?'skin':jog?'top':'dark');
  const sleeve=paint(jersey===5?'boot':long||zoe?'top':'skin');
  const upper=paint(jersey===5||jersey===0?'boot':jersey===6?'dark':'top');
  const heel=shoe===2||shoe===4||shoe===6;
  const spikes=shoe===0, race=shoe===5;
  const trainer=paint(shoe===2||shoe===3?'top':shoe===4?'dark':race?'accent':'boot');
  const mark = (color='#fff')=><path fill={color} stroke="none" d="M-10 -6H4Q15 -5 5 1L11 7H4L-3 -1H2Q7 -3 3 -3H-11ZM-7 -1H-2L-5 7H-11Z"/>;
  const R = mark();
  const white = '#edfeff';
  function arm(far:boolean) {
    return <g opacity={far ? .94 : 1}>
      <g transform={fit}>
      <path d="M-16 0 Q-17-16-3-18 17-21 17 4Q15 16 17 28 16 44 12 49L11 61 Q2 75-10 65L-14 40-12 21Z" fill={sleeve}/>
      <path d="M-13 22L5 27Q2 40-9 49L-12 47-5 60-10 63Z" fill="#060d2a" opacity=".54" stroke="none"/>
      <path d="M13 21Q18 38 8 45L12 33Z" fill={white} opacity=".68" stroke="none"/>
      {jersey!==1&&jersey!==8 && <>
        <path d="M-17 1Q-19-19 1-19 16-18 18-1L22 18 18 22 21 29 1 32-19 29-19 21-16 17Z" fill={look?upper:jacket}/>
        {(jersey===5||jersey===7)&&<path d="M-19 17L0 21 19 14 20 24 0 29-19 25Z" fill={jersey===5?cloth:'#fff'}/>}
        <path d="M-17 14L-5 21 14 14 0 23-19 25Z" fill={trim} stroke="none"/>
        <path d="M-16-3Q-7-25 11-13L-3-7Z" fill="#a0dcff" opacity=".58" stroke="none"/>
        <path d="M1 22L18 17 16 20Z M-17 24L3 25-16 27Z" fill="#a8e8ff" stroke="none"/>
        <g transform="translate(0 6) scale(.93)">{look&&(jersey===0||jersey===5||look.fabric===1)?mark('#0a2043'):R}</g>
        {jersey===0&&<path d="M-15-6L-2-17 11-13-3-10-12 9Z" fill={trim} stroke="none"/>}
      </>}
      </g>
      <g>
        <path d="M-11 0Q-10-12 4-9 17-5 14 17L9 46-8 45-13 21Z" fill={sleeve}/>
        <path d="M-12 5Q-6 28 6 36L-7 39-12 20Z" fill="#091337" opacity=".65" stroke="none"/>
        <path d="M8-4Q16 3 10 16L7 28Z" fill={white} opacity=".66" stroke="none"/>
        {long&&<path d="M-11 15L12 4 1 21 8 19-4 36 0 24-9 27Z" fill={jersey===5?cloth:trim} stroke="none"/>}
        <path d="M-11 34L10 36 11 49 15 56 10 74-8 73-16 60-10 46Z" fill={paint('dark')}/>
        <path d="M-12 38L9 40 10 44-12 43Z M-9 51L7 53 11 60-9 57Z" stroke="none" fill={trim}/>
        <path d="M-12 67L-12 62-4 60 11 67 9 75-6 75Z" fill={paint('skin')}/>
        <path d="M-11 64L-2 68M-7 71L-2 67M0 74L4 69M9 73L11 68" fill="none" stroke="#432032"/>
        <path d="M-9 32L8 35" stroke={white} strokeWidth="2"/>
      </g>
    </g>;
  }
  function foot(far:boolean) {
    const loose=cut===2||cut===4;
    return <g opacity={far ? .94 : 1}>
      <g transform={fit}>
      <path d={loose?'M-26-4Q-20-26 8-20 28-15 27 14L29 39 23 63 24 69 19 76 18 95Q-2 110-17 94L-21 76-19 70-26 45Z'
        :'M-24-4Q-20-26 8-20 25-14 25 14Q28 40 19 58L14 95Q-4 106-12 95L-16 62-22 44Z'} fill={leg}/>
      <path d="M-14 47Q-4 64 2 88L-9 91Z" stroke="none" fill="#061a37" opacity=".58"/>
      <path d="M18 45Q26 57 9 83Z" stroke="none" fill="#eaffff" opacity=".56"/>
      {loose ? <>
        <path d="M-20-11L-6-14 9 32-4 71-12 84-5 35Z M-20 69L11 73-17 76Z" fill="#051334" opacity=".8" stroke="none"/>
        {cut===4 ? <>
          <path d="M-23 26L7 22 11 58-18 62-24 57Z" fill={jacket}/>
          <path d="M-25 25L9 21 10 32-23 37Z" fill={paint('dark')}/>
          <path d="M-16 36L-14 59" stroke={trim} strokeWidth="3"/>
          <circle cx="-7" cy="29" r="2.5" fill={white}/>
        </> : <>
          <path d="M-12-5L-4 0 5 32-5 55 2 50-12 83-3 42-9 47 1 30Z" fill={trim} stroke="none"/>
          <path d="M-5 2L9 18" stroke={white} strokeWidth="2.5"/>
        </>}
      </> : pants===5||pants===7 ? <path d="M-22 8L8 16-10 38 8 24-10 79-6 44-15 51Z" fill={trim} stroke="none"/> :
      <g transform={look?'scale(1 '+[.55,1,1.16,.71,1.21,.96,1.43][pants]+')':undefined}>
      <path d={cut===3?'M-24-8L-11-18 16-18Q26-13 30 18L28 26 31 49 0 55-8 38-15 54-25 55-24 41-29 34-25 21Q-31 6-24-8'
        :'M-24-8L-11-18 16-18Q27-13 30 18L28 26 32 39 29 44 30 52-24 56-23 42-29 34-25 21Q-31 6-24-8'} fill={cut===1?paint('dark'):jacket}/>
      {cut===1||cut===3||cut===6 ? <>
        {cut===1&&<>
          <path d="M-22-7L2 0-14 24-5 21-18 47-13 29-21 33-9 7Z M23 27L9 45 26 39Z" fill={cloth} stroke="none"/>
          <path d="M-11-5L-3 10-9 22 0 18-16 40-13 25-18 28Z" fill={trim} stroke="none"/>
        </>}
        {cut===3&&<>
          <path d="M-22-7L-7-14-4 14-14 49-15 20-21 29Z" fill={trim} stroke="none"/>
          <path d="M-18 51L-8 32 2 51 30 46" stroke={white} fill="none" strokeWidth="3"/>
        </>}
        {cut===6&&<>
          <path d="M-23-8L-5-14-4 52-22 54Z" fill="#091432" stroke="none"/>
          <path d="M-18-9L-13-11-12 52-17 53Z M-10-12L-8-13-7 52-9 52Z" fill={trim} stroke="none"/>
          <path d="M-23 47L30 44" stroke={white} strokeWidth="3"/>
        </>}
        <path d={cut===3?'M-24 53L-16 52-8 36 1 53 30 48':'M-23 54L29 50'} fill="none" stroke={trim} strokeWidth="3"/>
      </> : <>
      <path d="M-21-9Q-19 9-9 24L-1 35 24 11 14 38-20 44Z" fill="#050c22" opacity=".58" stroke="none"/>
      <path d="M-19-13L-8-16-8 23 0 38 25 36 0 44-16 30Z" fill={trim} stroke="none"/>
      <path d="M-14 7L-8 17-4 28 9 29-7 31Z M-23 48L30 44 29 48-23 52Z" fill={white} stroke="none"/>
      <path d="M19-8L27 17 16 12Z" fill={white} stroke="none" opacity=".62"/>
      </>}
      <g transform={pants===0?'translate(11 19) scale(.7 1.15)':'translate(11 22) scale(.8)'}>{look?.fabric===1&&cut!==1?mark('#0a2043'):R}</g>
      {pants===4&&<>
        <path d="M-20 19L6 17 10 39-16 44Z" fill={jacket}/>
        <path d="M-21 17L8 15 10 22-20 27Z" fill={paint('dark')}/>
        <path d="M-13 31L3 29-12 36Z" fill={trim} stroke="none"/>
      </>}
      </g>}
      {pants===0&&<>
        <path d="M-19 33L7 38-7 51 9 44-11 71-4 54-13 58Z" fill={cloth} stroke="none"/>
        <path d="M-17 37L1 42-7 51 6 46-9 62-2 51-12 58-5 44Z" fill={trim} stroke="none"/>
        <path d="M-16 32L10 38-4 48 3 39Z" fill={white} stroke="none"/>
      </>}
      </g>
      <g>
        <path d="M-11 0Q-10-10 5-9 16-7 14 7L10 28 7 87-10 86-12 64-19 35Q-20 22-12 16Z" fill={pants===7?paint('skin'):leg}/>
        {pants===7&&<path d="M-13-3Q6-19 15 1L12 32-20 36-12 12Z" fill={paint('dark')}/>}
        {jog&&<path d="M-14-2L14-6 15 16 11 22 15 30 9 61 12 69-14 70-18 50-16 43-21 37Z" fill={jacket}/>}
        <path d="M-13 9L-4 23-10 43-7 75-17 30Z" fill="#050d2d" stroke="none" opacity=".7"/>
        <path d="M7 5L13 2 6 50 0 70Z" fill={white} stroke="none" opacity=".5"/>
        {(cut===5||cut===7)&&<path d={cut===7?'M-14 27L2 9-4 24 3 22-10 33Z':'M-11 51L5 12-1 34 7 30-5 52Z'} fill={cut===7?white:cloth} stroke="none"/>}
        {cut===7&&<path d="M-19 34L12 30" stroke={trim} strokeWidth="3"/>}
        {loose ? <>
          {cut===4 ? <>
            <path d="M-14 1L14-3 15 9-15 12Z" fill={paint('dark')}/>
            <path d="M-14 5L14 1" stroke={trim} strokeWidth="2.5"/>
            <path d="M-14 31L4 21-5 39 7 36-12 56-5 42-13 45Z" fill={trim} stroke="none"/>
          </> : <path d="M-6 25L-1 17-5 36 5 32-6 61-2 40-10 44Z" fill={trim} stroke="none"/>}
          <path d="M-14 66L11 64 10 81-12 82Z" fill={paint('dark')}/>
        </> : <>
        <path d="M-15 58L10 55 9 83-12 85Z" fill={paint('boot')}/>
        <path d="M-13 63L9 61" stroke={trim} strokeWidth="4"/>
        <g transform="translate(-2 72) scale(.6)" fill="#091737">{R}</g>
        </>}
        <g>
          {heel&&<path d="M-14-18L9-16 14-7 1-3-15-4Z" fill={trainer} stroke={trim}/>}
          <path d="M-14-6L-7-10 3-5 11-11 23-2 36 2Q48 3 43 12L27 16 1 14-14 16Z" fill={look?trainer:paint('boot')}/>
          <path d="M-12-5L0 0 15-6 9 4 25 4 13 9-6 9Z" fill={paint('dark')} stroke="none"/>
          <path d="M-15 9L2 11 19 9 29 10 44 6 43 12 27 16 1 14-14 16Z" fill={trim}/>
          <path d="M12-6L19-9M16-3L23-6M21 0L27-2" stroke="#183451" strokeWidth="2.4"/>
          <path d="M-7 3L5 4-1 8Z" fill={trim} stroke="none"/>
          {spikes&&<path d="M-10 3L7-3 5 1 29 6 0 5Z" fill={cloth} stroke="none"/>}
          {shoe===3&&<path d="M-9 12L27 12" stroke="#001335" strokeWidth="4" strokeDasharray="4 2"/>}
          {shoe===4&&<path d="M-12 14L39 12" stroke="#1b2840" strokeWidth="5" strokeDasharray="6 3"/>}
          {(race||shoe===6)&&<path d="M-10-4L13-8 16-3-10 1Z M17-4L24-1 20 6 13 4Z" fill={cloth}/>}
          {heel&&<path d="M-12-4L-2 2 16-3 1 6-10 4Z" fill={trim} stroke="none"/>}
        </g>
      </g>
    </g>;
  }
  return <svg ref={ref} className="stride" viewBox="0 0 400 400" aria-hidden="true" stroke="#091634" strokeWidth="1.8" strokeLinejoin="round">
    <defs>
      {look ? <RunnerPaint look={look} id={id} skin={skin} cloth={cloth} trim={trim} teamVisor={teamVisor}/> : Object.entries({skin,top:cloth,dark:'#29355a',boot:'#f1f8ff'}).map(([key,color])=>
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
        <g transform={fit}>
        <path d={look?"M-10-109L-8-130 14-130 22-103 10-97Z":"M-13-115L-14-130 19-128 25-96 1-84Z"} fill={paint('skin')}/>
        <path d="M-26 0L-29-8-23-18-27-23-20-33-29-73Q-36-102-20-110L7-115 30-102Q45-78 27-54L22-26 29-19 24-15 28-2 8 4Z" fill={jacket}/>
        <path d="M-19-102L-3-77-5-51 8-34-11-43-13-18-26-6-21-28-28-65Z" fill="#060d24" opacity=".8" stroke="none"/>
        <path d="M-29-78L-19-56 17-45 33-62 23-33-13-40-23-37Z" stroke="none" fill={trim}/>
        <path d="M-22-47L18-39-5-37Z M2-16L20-26 26-19Z M-23-14L1-20-16-9Z" fill="#a6e2fc" stroke="none"/>
        <path d="M27-101Q41-89 35-77L21-96Z M23-30L27-20 22-22Z" fill={white} stroke="none"/>
        {(jersey===1||jersey===8)&&<path d="M-21-99Q12-107 8-77L-4-55-19-63-16-71Q-3-100-21-99" fill={trim}/>}
        {jersey===8&&<path d="M-21-23L21-28 25-18-25-14Z M-24-10L24-14 24-10-24-6Z" fill={white} stroke="none"/>}
        {jersey===4&&<path d="M-24-103L18-106 35-85 28-69 11-80-17-48Z" fill={paint('boot')}/>}
        {jersey===5&&<path d="M-25-10L26-15 28-6-25 1Z" fill={trim}/>}
        {jersey===6&&<path d="M-24-76L1-88 28-72 0-58-4-26-19-41Z" fill={trim}/>}
        {(jersey===0||jersey===3||jersey===4||!look) && <>
          <path d="M22-109Q-4-115-10-120-46-129-55-107L-34-104-44-99Q-29-91-6-103Z" fill={jacket}/>
          <path d="M-53-109Q-49-121-26-121L7-113-31-114Z" fill={trim} stroke="none"/>
          <path d="M23-99L35-83 25-62 20-30" fill="none" stroke="#cfdef3" strokeWidth="1"/>
        </>}
        {look&&<g transform="translate(19 -71) skewY(-10) scale(.9)">{R}</g>}
        </g>
        <g>
          {look ? <RunnerProfile look={look} paint={paint} trim={trim} teamVisor={teamVisor}/> : <>
          {zoe && <path d="M-1-52Q-52-54-78-25T-124-2M-4-42Q-55-41-68-18T-112 12M-7-35Q-46-32-53-15T-100 23" fill="none" stroke="#391627" strokeWidth="7" strokeDasharray="5 .5"/>}
          <path fill={paint('skin')} d="M-11-3L-10-18Q-28-50-1-56Q23-56 24-35L30-24L25-22L20-10L10-11L7-1Z"/>
          <path fill="#160e24" d={zoe
            ? 'M-19-17Q-44-44-25-57Q7-79 22-48L-3-39Z'
            : 'M-15-16L-29-28L-20-30L-42-42L-27-43L-39-55L-19-52L-30-67L-12-58L-12-70L-2-58L5-69L10-58L19-66L25-45L-1-35Z'} />
          <path fill={trim} d="M-15-38L26-44L25-33L7-32Z"/>
          </>}
        </g>
      </g>
      {foot(false)}{arm(false)}
    </g>
  </svg>;
}

// These are the Creator's haircuts in side elevation. The moving
// ponytail is a separate first path so it inherits the rig's existing sway.
const haircuts=[
  'M-16-16L-30-25-24-26-41-34-30-35-49-47-33-46-46-58-24-54-36-69-15-61-23-73-7-65-5-75 3-65 12-73 13-65 23-68 20-60 31-61 24-53 28-50 13-49 5-44-2-29-6-34-10-24Z',
  'M-15-15Q-27-17-25-26C-35-29-32-37-29-39Q-37-46-27-51Q-30-63-18-62Q-13-72-4-66C5-74 10-68 14-66Q24-68 24-61C35-60 34-48 24-46Q21-42 17-44Q10-40 7-44L0-33Q-5-38-11-34Z',
  'M-16-13C-38-27-37-52-16-60Q12-70 26-49L11-50Q0-45-1-30L-9-33Z',
  'M-15-14L-25-21-22-25-32-30-27-34-37-42-28-42-35-54-21-52-25-62-12-58-7-68 1-62 8-69 11-63 25-64 22-57 30-55 23-48 13-50 6-46-1-29-8-35Z',
  'M-16-15C-48-49 2-82 25-49L12-50 3-43-1-31-8-34Z',
  'M-15-14Q-31-22-29-39C-36-57-14-67-2-64Q18-63 25-48L10-50Q1-43-1-27L-7-33Z',
  'M-15-14Q-36-33-24-51Q-32-54-31-63C-29-81-4-78-7-62Q15-64 25-49L8-50 1-41-2-29-7-34Z',
  'M-16-15Q-34-35-24-50C-49-69-5-88-5-62Q19-65 25-48L10-47 0-30-8-35Z',
  'M-16-15L-41-36-30-35-47-51-32-49-43-70-25-63-31-80-15-69-19-83-5-71-7-80 8-66 10-74 26-51 9-48-2-29-8-34Z',
  'M-12-7Q-34-3-31-29C-47-68 5-78 27-48L12-46Q2-38 2-29L9-8-1-15-1-5Z',
];

type Paint=(key:string)=>string;
function RunnerProfile({look,paint,trim,teamVisor}:{look:Look;paint:Paint;trim:string;teamVisor:boolean}){
  const {hair,accessory,face,model}=look;
  const sprint=accessory===6,alpine=accessory===7;
  const swept=hair===2||hair===5||hair===6;
  const jaw=['Q20-7 12-9L-4-18','Q21-7 15-10L-5-20','Q23-8 17-10L-5-22',
    'Q17-6 7-11L-6-18','Q22-6 16-9L-4-22','L23-6 8-7-4-16','Q21-9 19-11L-5-22',
    'Q21-4 14-6L-5-21','Q17-6 7-9L-6-16'][face];
  return <>
    {hair===2&&<path d="M-19-48C-46-80-64-39-85-39L-78-34-107-24Q-90-22-76-28L-83-19C-54-24-59-58-24-36Z" fill={paint('hair')}/>}
    {hair===5&&<path d="M-15-53Q-48-78-73-54T-111-44 M-17-48Q-43-69-68-41T-109-24 M-20-42Q-41-59-61-33T-94-12 M-18-42Q-48-42-45-23T-75 1"
      stroke={paint('hair')} strokeWidth="9" strokeDasharray="6 .55" fill="none"/>}
    <g transform={model?'scale(.94 .97)':undefined} strokeWidth="1.25">
      <path d="M-12 3L-15-26 8-20 5-2Z" fill={paint('skin')} stroke="none"/>
      <path d={'M-14-17Q-29-32-16-51C-6-65 22-59 24-44L25-40 23-36Q23-32 31-27L30-25 26-24 27-21 25-20 26-18 24-16Q25-13 23-11'+jaw+'Z'} fill={paint('skin')}/>
      <g stroke="none">
        <path d="M-12-28L-3-31 6-20 22-13 10-12-8-19-6-5-15-3Z" fill="#390e26" opacity=".36"/>
        <path d="M10-26L21-30 18-27Z M23-38L22-33 30-27 28-27 21-32Z" fill="#fff3cd" opacity=".69"/>
        <path d="M22-24L27-25 25-26Z M8-40L14-42 24-40 23-38Z" fill="#2c1025"/>
        <path d="M10-37L23-36Q20-30 10-37" fill="white"/>
        <ellipse cx="19.8" cy="-35.5" rx="1.9" ry="2.1" fill="#101437"/>
        <path d="M7-39L23-37 22-35 12-36Z" fill="#230f20"/>
        <path d="M15-20L26-22 26-19Q21-17 15-20" fill={model?'#aa2847':'#6f2435'}/>
        <path d="M15-20L26-21 25-20Z" fill="#351125"/>
        <path d="M3-23L10-25 6-22 11-23 5-20Z" fill="white" opacity=".65"/>
      </g>
      <path d={haircuts[hair]} fill={paint('hair')}/>
      {swept&&<path d="M-17-15Q-35-37-22-54M-12-21Q-23-34-20-53M-12-36Q-5-48-18-58M22-51Q2-61-12-58M11-47Q-1-52-10-56" fill="none" stroke="#fff" opacity=".23"/>}
      {(hair===2||hair===5)&&<path d="M-24-55L-30-59-36-44-28-41Z" fill={trim}/>}
      {hair===6&&<path d="M-26-56L-9-63" stroke={trim} strokeWidth="4"/>}
      {hair===1&&<path d="M-23-50Q-12-61-7-52M-15-34Q-24-48-12-47M5-59Q9-68 17-59M6-52Q14-47 16-55M-21-42Q-33-45-27-48" stroke="#fff" opacity=".44" strokeWidth="2" fill="none"/>}
      {(hair===0||hair===3)&&<path d="M-26-52L3-57-3-59 16-61-1-54 2-53-11-45-6-51Z M-24-35L-10-35-28-42-14-40Z" fill="#beeaff" opacity=".4" stroke="none"/>}
      <path d="M-3-25Q-9-24-11-34C-13-41-4-39-2-35L0-32" fill={paint('skin')}/>
      <path d="M-8-31Q-10-39-5-34L-6-31-3-30" fill="none" stroke="#843e37"/>
      {(accessory===4||model===1&&hasVisor(accessory))&&<ellipse cx="-5" cy="-21" rx="5.6" ry="8" fill="none" stroke="#ffd14c" strokeWidth="2.4"/>}
      {accessory===2&&<path d="M-27-46Q-2-42 25-52L26-44Q-3-35-27-40Z" fill={trim}/>}
      {accessory===3&&<>
        <path d="M-7-32Q-16-58-1-65" stroke={paint('dark')} strokeWidth="6" fill="none"/>
        <circle cx="-6" cy="-32" r="10.6" fill={paint('dark')} stroke={trim} strokeWidth="2.6"/>
        <path fill={trim} d="M-10-36H0L-8-28-4-34Z" stroke="none"/>
      </>}
      {(accessory===0||accessory===5)&&<>
        <path d="M-13-37L9-39 9-35-8-35Z" fill={trim}/>
        <path d={accessory===0?'M-3-38L29-46Q32-37 26-30L13-30Q5-31-3-38Z':'M5-40L31-43 26-30 13-30Z'} fill={paint('glass')} stroke="#061131" strokeWidth="2"/>
        <path d="M4-38L29-44 27-42Z M12-38L20-41 14-32Z M22-42L19-34 25-42Z" fill="white" opacity=".84" stroke="none"/>
      </>}
      {(sprint||alpine)&&<g stroke="#130f26">
        <path d={sprint?'M-13-37Q-8-42 8-41L8-36Q-5-39-13-35Z':'M-14-38Q-10-44 9-44L9-32Q-5-38-14-34Z'} fill={teamVisor?(model?'#ff279e':'#16caff'):trim} strokeWidth="1.8"/>
        <path d={sprint?'M-4-40L-3-38 M-1-40L0-38':'M-5-42L-3-37 M-2-42L0-37'} stroke="white" strokeWidth="1.4"/>
        <path d={sprint?'M3-41L29-42Q31-39 26-31Q9-28 3-41Z':'M3-44Q15-46 29-45Q32-43 28-30Q20-26 8-29Q2-32 3-44Z'}
          fill={paint('glass')} strokeWidth={sprint?1.4:2.6}/>
        <path d={sprint?'M4-41L29-42':'M6-44L27-44'} stroke="#c7eaff" strokeWidth={sprint?1.7:.9}/>
        <path d={sprint?'M13-39L20-40 16-33Z':'M10-42L19-43 13-31Z M23-43L26-43 21-35Z'} fill="white" opacity=".75" stroke="none"/>
      </g>}
      {hair===5&&<path d="M4-46Q-5-44 2-23L-1-17" stroke={paint('hair')} strokeWidth="2.3" fill="none"/>}
    </g>
  </>;
}

function RunnerPaint({look,id,skin,cloth,trim,teamVisor}:{look:Look;id:string;skin:string;cloth:string;trim:string;teamVisor:boolean}){
  const gloss=(teamVisor?look.model===1:look.accent===3)?'#fe39ef':'#229cff';
  const swatches={skin,top:cloth,dark:'#142853',boot:'#e1eeff',hair:choices.tint[look.tint],accent:trim};
  return <>
    {Object.entries(swatches).map(([key,color])=>
      <linearGradient id={id+key} key={key} x2=".95" y2=".23">
        <stop stopColor="#9cecff"/>
        <stop offset=".09" stopColor={key==='skin'?'#6c2f31':'#091332'}/>
        <stop offset=".34" stopColor={color}/>
        <stop offset={key==='hair'?.88:.74} stopColor={color}/>
        <stop offset=".98" stopColor={key==='skin'?(look.skin>2?'#b36143':'#f6b276'):key==='hair'?'#6183ab':'#beeeff'}/>
        <stop offset="1" stopColor={key==='skin'?'#ffcf94':key==='hair'?'#a6ebff':'#fcffff'}/>
      </linearGradient>)}
    <linearGradient id={id+'glass'} x2=".22" y2="1">
      <stop stopColor="#070629"/><stop offset=".38" stopColor={gloss}/><stop offset=".49" stopColor="white"/>
      <stop offset=".57" stopColor={gloss}/><stop offset=".91" stopColor="#181765"/><stop offset="1" stopColor={teamVisor?gloss:trim}/>
    </linearGradient>
  </>;
}
