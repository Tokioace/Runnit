import { useId, useMemo, useSyncExternalStore } from 'react';
import { choices, getLook, teamLook, hasVisor, readPref, isRunnerImage, matchesArt, type Identity, type Look } from './settings';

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
// Lightweight fallback when a device cannot render or cache the local kit.
// No image or identifying data is sent to another account.
export type Frame = 'head' | 'portrait' | 'body' | 'top' | 'legs' | 'shoes';
const frames:Record<Frame,string> = {
  head:'92 0 142 122', portrait:'65 0 195 190', body:'-9 0 338 724',
  top:'53 106 214 228', legs:'47 300 225 284', shoes:'165 578 170 158',
};
const faces = [
  'M123 49Q156 15 200 47L201 62L205 75 201 78 198 96 181 114 173 114 142 101 128 83Z',
  'M123 49Q156 15 199 47Q204 58 200 70L204 76 200 79Q198 104 177 111Q139 103 128 83Z',
  'M127 49Q156 15 198 47L200 65 206 77 199 80 197 94 183 116 171 116 153 104 130 82Z',
];

type Props = Identity & { imageOnly?: boolean; look?: Look; portrait?: boolean; head?: boolean; className?: string; frame?:Frame };
export default function Runner({ userId, imageOnly, look, portrait, head, className, frame }: Props) {
  const change = useSyncExternalStore(subscribe, snapshot, snapshot);
  const saved = useMemo(() => getLook(userId), [userId, change]);
  const kit = look ?? saved;
  const id = useId();
  const g = (key: string) => 'url(#' + id + key + ')';
  const skin = choices.skin[kit.skin], hair = choices.tint[kit.tint];
  const base = choices.fabric[kit.fabric], trim = choices.accent[kit.accent];
  const scale = [.88, 1, 1.14][kit.build]*(kit.model?.87:1);
  const camera = frame ?? (head ? 'head' : portrait ? 'portrait' : 'body');
  const image = useMemo(() => {
    if(camera!=='body'&&camera!=='portrait'&&camera!=='head')return;
    // A personal capture belongs to the saved outfit, never to an unrelated
    // slot, the default after logout, or a temporarily unreadable preference.
    if(!frame&&!look){
      const stored=readPref(userId,'runner');
      if(stored)try{
        const art=JSON.parse(readPref(userId,'runnerArt') || 'null');
        if(matchesArt(kit,art?.look,stored)&&isRunnerImage(art[camera])){
          const width=camera==='body'?176:160, height=camera==='body'?376:160;
          return {viewport:'0 0 '+width+' '+height, width,height,src:art[camera]};
        }
      }catch{ /* Ignore incomplete image caches. */ }
    }
    // Same geometry, visor, palette and camera as the first TeamStudio draw.
    // These local stills also cover first paint and devices without WebGL.
    const preset=teamLook(kit.model===1?1:0,false);
    if(!matchesArt(kit,preset,null))return;
    const source='/street/athletes/'+(kit.model===1?'zoe':'zak');
    return camera==='body'
      ? {viewport:'0 0 464 1000',width:464,height:1000,src:source+'-body.webp'}
      : {viewport:camera==='head'?'40 6 280 280':'0 0 360 360',width:360,height:360,src:source+'-portrait.webp'};
  },[frame,camera,userId,look,kit,change]);
  if(image)return <svg viewBox={image.viewport} role="img" aria-label="Persönlicher Runner" className={className}
    data-view={camera} xmlns="http://www.w3.org/2000/svg"><image href={image.src} width={image.width} height={image.height}/></svg>;
  if(imageOnly)return null;
  const legs = camera === 'body' || camera === 'legs' || camera === 'shoes';
  const upper = camera !== 'head' && camera !== 'shoes';
  const ink='#060f26', light='#e7faff', blue='#5ddaff';
  const dark=g('nylon'), cloth=g('jersey'), white=g('shell'), warm=g('arm'), neon=g('neon');
  const jacket = [0,4,5,6].includes(kit.top);
  const team = [2,3,7].includes(kit.top);
  const oval = kit.face===1;
  const slim = kit.face===2;
  const sprint = kit.accessory===6, alpine = kit.accessory===7;
  const shield = kit.model ? '#ff279e' : '#16caff';
  const shorts = [1,3,6].includes(kit.legs);
  const jogger = [2,4].includes(kit.legs);
  const high = [2,4,6].includes(kit.shoes);
  const street = [1,3,4].includes(kit.shoes);
  const logo=(transform:string, color=white)=><path transform={transform} d="M1 0H30Q43 1 36 10L24 15 34 24H23L13 13 29 7 28 6H14L3 24H-6L6 5Z" fill={color} stroke="none"/>;
  // A mirrored limb faces outwards, but embroidery must stay readable.
  const patch=(side:number,transform:string,color:string)=>logo(
    transform+(side<0?' translate(30 0) scale(-1 1)':''),color,
  );
  const swatches: Record<string,string[]> = {
    nylon: [blue,'#344e72','#10182f','#202a44','#0a1027','#030719','#506490'],
    jersey: [blue,base,'#03081b',base,base,'#030b21',base],
    shell: ['#51caed','#fff','#bcd1ec','#fff','#8297b8','#405371','#bdeafb'],
    trim: [trim,'#fff',trim,trim,'#0e3357'],
    neon: ['#fff',trim,trim,trim,'#164c66'],
    arm: [blue,skin,skin,skin,'#732839','#31142a',skin],
    metal: ['#13174a','#63e7ff','#fff','#1b557f','#020d33','#66cfff','#fff'],
    fibre: [blue,hair,hair,'#080920',hair,'#080920'],
    lens: sprint||alpine
      ? kit.model ? ['#250938','#7905b2',shield,'#ffcefc','#d718ad','#5e018d','#210531']
        : ['#020d40','#0631bf',shield,'#cefcff','#099cff','#0634a1','#051748']
      : ['#020d40','#1348cb','#26c3ff','#cefcff',trim,'#0834a1','#051748'],
  };
  return <svg viewBox={frames[camera]} role="img" aria-label="Persönlicher Runner" className={className}
    strokeLinejoin="round" strokeLinecap="round" data-view={camera} xmlns="http://www.w3.org/2000/svg">
    <defs>
      {Object.entries(swatches).map(([name, colors])=>
        <linearGradient id={id+name} key={name}
          x2={name==='lens'?'.28':name==='metal'?'.07':'1'}
          y2={name==='lens'||name==='metal'?'1':name==='shell'?'.38':'.16'}>
          {colors.map((c,i)=><stop key={i} offset={i/(colors.length-1)} stopColor={c}/>)}
        </linearGradient>)}
      <radialGradient id={id+'face'} cx=".66" cy=".6" r=".68">
        <stop stopColor={skin}/><stop offset=".5" stopColor={skin}/><stop offset=".94" stopColor="#511831"/>
      </radialGradient>
      <linearGradient id={id+'toplight'} x2=".28" y2="1">
        <stop stopColor="white" stopOpacity=".77"/><stop offset=".35" stopColor="#bfeeff" stopOpacity="0"/>
        <stop offset="1" stopColor="#00052a" stopOpacity=".8"/>
      </linearGradient>
      <pattern id={id+'mesh'} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-27)">
        <path d="M0 0H6M0 3H6" stroke="#01031a" strokeOpacity=".43" strokeWidth="1.1"/>
        <path d="M0 0V6" stroke="#e1fcff" strokeOpacity=".23" strokeWidth=".8"/>
      </pattern>
      <pattern id={id+'flag'} width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="skewX(-22)">
        <path d="M0 0H7V7H0ZM7 7H14V14H7Z" fill="white"/>
      </pattern>
    </defs>
    {/* Tapered layered cuts. The near foot carries the weight, the far one turns out. */}
    {legs&&<g stroke={ink} strokeWidth="2.8">
      {[1,-1].map(side=><g key={side} transform={side===1?'translate(154 -12) skewX(2)':'translate(156 0) scale(-1 1) skewX(1)'}>
        <path d="M-5 327L57 323Q81 365 71 423L69 490Q96 524 85 568L79 625 86 658 52 668 40 579 31 547 31 511 17 450 3 388Z"
          fill={shorts?warm:dark}/>
        <g stroke="none">
          {shorts?<path d="M33 463 39 493 48 507 40 501 48 525 34 515ZM56 520Q76 531 72 551L65 531Z" fill="#6b2823" opacity=".45"/>:<>
            <path d="M31 490L53 505 58 518 65 562 80 586 62 596 45 558 35 524Z" fill={g('mesh')}/>
            <path d="M69 443L62 470Q56 488 65 501L83 524" fill="none" stroke={blue} strokeWidth="1.5" opacity=".63"/>
          </>}
          <path d="M25 449L52 481 40 499 31 473ZM48 486L65 465 65 482 57 506 47 506 37 497ZM37 528L59 570 67 621 61 621Z"
            fill={shorts?'#631d29':'#020719'} opacity=".65"/>
          <path d="M67 499L75 509Q87 534 81 566L77 593 75 546 51 515 69 526Z" fill={shorts?skin:cloth}/>
          <path d="M65 512L79 529 79 542 69 523 72 542 64 527 51 521Z" fill={trim}/>
          <path d="M36 495L46 510 57 511 44 513Z M72 507L82 530 86 552 81 579 83 548Z" fill={light} opacity=".65"/>
          <path d="M21 437Q52 455 71 422L70 452 58 469 61 445 45 466 37 457 51 485 32 471Z" fill={ink} opacity=".51"/>
          {!shorts&&<path d="M30 470 38 465 58 487 39 476ZM33 544L45 575 51 606 45 590Z" fill={blue}/>}
        </g>
        <path d="M44 588Q65 595 85 584L88 660 52 663Z" fill={white}/>
        <path d="M46 600Q70 609 86 596 M48 607Q70 616 86 603" strokeWidth="4" fill="none"/>
        <path d="M47 603Q70 612 86 600" stroke={trim} strokeWidth="3" fill="none"/>
        {patch(side,'translate(56 617) scale(.57)',ink)}
        {jogger?<g>
          <path d="M-7 324L59 311 79 363 77 414 87 447 80 466 89 492 82 502 99 553 96 589 103 605 94 620 96 641 44 645 34 611 40 584 25 544 28 502 17 475 3 402Z" fill={cloth}/>
          <path d="M23 477L54 503 84 483 69 510 86 502 62 533 88 521 58 556 87 546 68 581 94 595 52 596 91 616 43 629 37 606 60 619 42 592 60 578 34 540 48 549 31 519 47 531Z" fill={ink} opacity=".77" stroke="none"/>
          <path d="M70 357L81 362 92 473 85 480 72 421ZM82 535L93 549 94 593 85 563Z" fill={neon}/>
          <path d="M29 394L79 381 86 447 39 457Z" fill={dark}/>
          <path d="M29 397 80 383 82 396 34 410Z" fill={white}/>
          <path d="M32 418 45 418 48 469 40 484Z" fill={neon}/>
          {patch(side,'translate(55 419) scale(.55)',light)}
          <path d="M42 627L94 622 93 648 46 649Z" fill={dark}/>
        </g>:<g>
          <path d="M-6 320L56 306 77 347 75 381 86 427 45 448 13 448-5 380Z" fill={cloth}/>
          <path d="M0 348L19 358 38 401 20 388 33 418 27 414 34 445 12 445Z M64 341L73 364 64 405 60 389 34 413 57 375Z" fill={ink} stroke="none" opacity=".8"/>
          <path d="M59 324L73 342 62 383 41 404 52 381 45 384Z M74 370L83 424 46 444Z" fill={neon}/>
          <path d="M73 379 77 403 47 432Z" fill={white} stroke="none"/>
          <path d="M11 433Q51 435 83 411L88 429Q54 450 13 450Z" fill={dark}/>
          <path d="M14 442Q59 441 85 421" fill="none" stroke={light} strokeWidth="3"/>
          <path d="M17 399L37 395 41 424 21 425Z" fill={g('mesh')} stroke="none"/>
          {side===-1?patch(side,'translate(16 391) rotate(-8) scale(.64)',light):<path d="M14 368H49V382H14Z" fill={g('flag')} stroke="none"/>}
        </g>}
        {kit.legs>=3&&<path d="M75 354L54 405L80 414L77 438L51 450" fill="none" stroke={kit.legs===5?trim:white} strokeWidth={3+kit.legs}/>}
        {/* Midsole, segmented heel unit, laces, overlays and toe box */}
        <path d="M40 676L95 673 141 688 147 702Q134 711 97 711L79 706 70 712 37 711 34 702Z" fill={ink}/>
        <path d="M38 650L53 641 76 652 85 635 95 638 111 664 139 675Q148 679 147 694L141 702 105 704 77 696 39 701 33 684Z" fill={street?cloth:white}/>
        <path d="M38 650L57 644 79 656 89 642 111 671 108 684 84 682 67 674 53 676 36 667Z" fill={dark}/>
        {high&&<g>
          <path d="M37 617 51 627 78 624 89 616 102 657 56 666 39 658Z" fill={cloth}/>
          <path d="M38 633Q64 643 93 627L99 641 75 652 39 648Z" fill={neon}/>
          {patch(side,'translate(51 635) scale(.52)',ink)}
        </g>}
        <path d="M105 673L129 675 139 681 102 685Z M44 650L66 657 55 667 43 665Z" fill={g('mesh')} stroke="none"/>
        <path d="M35 660L63 674 91 657 97 665 66 685 37 679Z" fill={neon}/>
        <path d="M40 662 60 678 88 661 65 682Z" fill={ink} stroke="none"/>
        <path d="M32 678Q57 685 69 684L95 689 108 677 134 676 144 682 116 685 106 693 144 691 148 696 131 704 105 705 71 696 36 702Z" fill={street?neon:white}/>
        <path d="M38 689 68 690 61 697 39 697Z" fill={neon}/>
        <path d="M83 651 96 648 M86 658 102 655 M91 665 107 662 M96 671 111 669" stroke="white" strokeWidth="4"/>
        <path d="M112 694 141 693M43 682L58 685" stroke="white" fill="none"/>
        {street&&<path d="M37 663 65 676 89 665 99 670 63 689 42 682Z" fill={cloth} stroke="white" strokeWidth="2"/>}
        {kit.shoes>=3&&<path d="M42 691L80 690L118 699" stroke={kit.shoes===5?ink:trim} strokeDasharray={kit.shoes+' 3'} strokeWidth="8" fill="none"/>}
        <path d="M43 705H66M104 707L137 705" stroke={trim} fill="none" strokeDasharray="4 5"/>
      </g>)}
      <path d="M86 305 221 302 226 338 165 368 148 370 87 335Z" fill={cloth} stroke="none"/>
      <path d="M93 322 143 340 164 336 210 315 184 338 166 345 160 374 148 374 144 349Z" fill={ink} stroke="none"/>
    </g>}
    {upper&&<g transform={`translate(155 0) scale(${scale} 1) translate(-155 0)`} stroke={ink} strokeWidth="2.8">
      <g transform="rotate(-3 156 300)"><g className="kit-jacket">
        {kit.hair===2&&<path d="M140 47C68 4 57 80 37 108Q24 124 1 124Q24 137 47 121L34 142Q66 138 80 111T135 59Z" fill={g('fibre')}/>}
        {/* Individual arms, articulated around different shoulder and wrist heights */}
        {[-1,1].map(side=><g key={side} transform={side===1?'translate(152 2) rotate(-5 68 155)':'translate(157 0) scale(-1 1) rotate(-1 71 153)'}>
          <path d="M45 144Q68 124 88 158Q103 178 98 206L105 242Q118 267 109 291L104 333 80 335 71 294 66 263 68 239Q55 223 54 192Z" fill={warm}/>
          <path d="M58 186 78 173 72 197 64 205 84 229 94 221 82 245 92 240 77 267 85 298 89 324 81 322 67 268 71 235 58 215Z" stroke="none" fill="#510f31" opacity=".58"/>
          <path d="M93 204Q88 220 75 223L86 214ZM95 246Q112 257 98 296L99 257 89 271Z" fill="#fff3cd" opacity=".57" stroke="none"/>
          {side===1&&!jacket&&<path d="M56 207Q91 209 100 197L102 219Q85 232 63 228Z" fill={dark}/>}
          {team&&<g>
            <path d="M47 140Q105 126 106 199Q75 212 54 202Z" fill={white}/>
            <path d="M55 199Q83 207 105 196" stroke={trim} strokeWidth="6" fill="none"/>
            <path d="M81 148L96 165 64 194 74 174 68 176Z" fill={neon}/>
          </g>}
          {jacket&&<g>
            <path d="M39 142Q74 121 97 164L104 186 104 221 110 236 103 243 116 260 111 269 119 286 111 304 112 322 87 330 73 313 65 282 68 271 56 246 63 233 55 193Z" fill={white}/>
            <path d="M71 141Q101 150 102 192L94 173 92 197 71 208 89 202 63 226 79 207 67 211 74 177Z" fill={cloth}/>
            <path d="M78 142L99 164 101 181 94 166 75 186 82 159Z" fill={neon} stroke="none"/>
            <path d="M62 205L78 191 96 186 103 193 102 218 79 228 97 210 83 213 72 226Z" fill={g('mesh')} stroke="none"/>
            <path d="M71 183 97 189 99 208 76 213Z" fill={dark}/>
            {patch(side,'translate(81 190) scale(.43 .56)',light)}
            <path d="M62 226L81 217 67 237 97 219 85 239 105 237 71 252 100 248 74 264 115 261 88 275 106 276 77 296 67 280 72 269 58 247 66 236Z" fill="#182948" opacity=".8" stroke="none"/>
            <path d="M69 282L117 271 119 289 110 317 83 328 72 308Z" fill={cloth}/>
            <path d="M75 310 116 282 114 298 88 320Z" fill={neon}/>
            <path d="M81 316L112 310 111 330 83 337Z" fill={dark}/>
            <path d="M96 165 103 185 103 213M111 250 116 258M113 276 118 286" fill="none" stroke="white" strokeWidth="3.5"/>
          </g>}
          {/* Wraps and fingerless gloves */}
          <path d="M78 323L108 320 112 344 115 357 121 369 117 380 107 390 88 385 79 374 78 355 82 342Z" fill={dark}/>
          <path d="M78 328L109 321 111 332 80 339Z" fill={neon}/>
          <path d="M83 349L107 341 114 358 98 367 89 364Z" fill={cloth}/>
          {patch(side,'translate(89 351) rotate(-17) scale(.54 .54)',white)}
          <path d="M88 367L100 371 114 362 121 371 117 379 107 390 99 392 91 387 86 377Z" fill={warm}/>
          <path d="M93 372L104 383 102 389M102 371L111 381 109 386M111 368L118 376 M84 360Q75 373 89 378L94 373 92 367Z" fill={dark}/>
          <path d="M113 363 119 370M103 371 108 377M94 373 99 379" stroke="#ffe2b7" fill="none" strokeWidth="1.6"/>
        </g>)}
        <path d="M130 81L182 90 181 121 212 141 167 186 99 139 126 121Z" fill={warm}/>
        <path d="M128 94L166 107 181 102 177 122 163 156 150 121 136 112 145 146 117 125Z" fill="#37172d" opacity=".78" stroke="none"/>
        <path d="M174 116L175 135 168 147Z" fill="#ffe2bb" stroke="none"/>
        <path d="M81 141L119 126 164 163 188 130 225 145 214 195 221 221 203 261 211 285 206 300 217 323 137 332 96 327 100 297 93 284 99 267 83 219 77 193Z" fill={cloth}/>
        <path d="M87 154L98 207 119 230 172 215 150 232 205 230 176 243 151 245 194 252 165 255 121 241 138 261 98 240 83 219Z M98 265L143 278 179 270 146 285 189 281 126 296 99 290 127 286Z M206 265L182 294 203 286 192 311 156 317 210 318 207 303 212 283Z" fill={ink} opacity=".82" stroke="none"/>
        <path d="M115 168L153 177 178 166 201 171 213 205 193 215 177 210 139 218 106 209Z" fill={g('toplight')} stroke="none" opacity=".32"/>
        <path d="M103 254L143 270 106 264 99 282 93 278Z M211 238L197 264 171 272 197 256Z" fill={neon} stroke="none"/>
        <path d="M102 312Q161 322 209 308L214 332Q149 347 96 332Z" fill={dark}/>
        <path d="M109 320Q155 332 209 317" fill="none" stroke={trim} strokeWidth="3"/>
        <path d="M138 317L174 318 174 336 140 336Z" fill={g('metal')}/>
        <path d="M144 321H168V332H144Z" fill={ink}/>
        {logo('translate(151 322) scale(.31 .4)',trim)}
        {jacket?<g>
          {/* Double collar, layered shell, wind vents, taped seams, pull-tabs */}
          <path d="M112 129L70 145 86 206 78 229 94 272 84 286 92 305 80 334 117 344 148 327 149 264 138 207Z" fill={white}/>
          <path d="M200 135L226 145 228 203 220 228 213 255 223 282 218 291 228 326 207 340 187 331 191 277 190 210Z" fill={white}/>
          <path d="M82 153L94 171 100 215 128 247 106 244 124 275 103 268 113 285 95 305 135 296 121 323 93 320 87 310 95 301 94 275 80 237 88 214Z M215 173L217 215 199 241 215 228 206 264 216 280 202 272 213 303 194 314 220 321 218 299 221 280 210 251 227 207Z" fill={cloth} stroke="none"/>
          <path d="M74 151L89 143 122 183 126 201 97 189 109 208 96 208Z M208 142L223 147 217 181 195 204 202 181 193 185Z" fill={neon}/>
          <path d="M86 218L139 273 132 295 79 228Z M208 263L203 283 191 295 195 281Z" fill={g('mesh')} stroke="none"/>
          <path d="M97 243L120 272 95 254ZM92 321L116 324 144 307 143 319 116 338 86 330Z M223 314L222 327 208 337 188 325 190 310 207 322Z" fill={neon} stroke="none"/>
          <path d="M106 275 132 301M202 277 213 297" stroke={ink} strokeWidth="5"/>
          <path d="M110 276 133 298M200 282 209 297" stroke={light} strokeWidth="1.7"/>
          <path d="M111 178L139 246 145 330M197 178L191 247 190 330" stroke={ink} strokeWidth="7" fill="none"/>
          <path d="M111 178L139 246 145 330M197 178L191 247 190 330" stroke={white} strokeWidth="2.3" strokeDasharray="1 3" fill="none"/>
          <path d="M125 119L90 99 66 101 58 114 63 134 99 160 147 191 131 149Z M180 124L194 102 226 98 235 115 228 142 201 161 183 185 187 138Z" fill={dark}/>
          <path d="M59 111L89 112 127 139 143 180 101 135 68 132Z M185 168L198 126 228 106 215 130 203 135Z" fill={neon}/>
          <path d="M60 116L91 126 145 184 108 169 78 151 62 133Z M226 111L231 136 183 185 197 151Z" fill={white}/>
          <path d="M99 143L143 185 125 179 93 157Z M203 153L222 128 204 163 192 171Z" fill={cloth}/>
          <path d="M112 153Q129 168 125 210L122 233M204 154Q196 189 207 215" fill="none" strokeWidth="4.3"/>
          <path d="M113 155Q130 180 124 221M205 155Q198 182 207 209" fill="none" stroke="white" strokeWidth="1.5"/>
          <path d="M122 219L121 233M207 208L208 221" stroke={trim} strokeWidth="4"/>
          <path d="M115 323L126 330 105 397 96 393Z" fill={dark}/>
          <path d="M103 363L113 365 106 390 98 386Z" fill={g('flag')} stroke="none"/>
          {logo('translate(154 186) scale(.82 .9)',light)}
        </g>:<g>
          <path d="M111 130Q136 157 165 159Q186 148 188 129L199 132Q190 168 164 170Q125 167 102 133Z" fill={dark}/>
          <path d="M107 132Q137 165 165 164Q185 157 194 132" fill="none" stroke={trim} strokeWidth="3.5"/>
          <path d="M86 147L102 159 99 199 118 231 93 218Z M222 155L208 185 210 214 195 228 220 219Z" fill={neon}/>
          <path d="M88 177L121 218 124 249 104 231Z M217 182L202 222 201 251 221 220Z" fill={g('mesh')} stroke="none"/>
          {team?<g stroke="none">
            <path d="M78 144 106 130 121 154 108 175 106 214 83 222 76 192ZM196 133 224 145 222 204 214 217 201 193 207 153Z" fill={white}/>
            <path d="M81 177 116 155 139 164 93 183Z M88 212 210 184 218 208 97 237Z" fill={neon}/>
            <path d="M90 208 211 180 216 201 94 229Z" fill={dark}/>
            <path d="M99 223 160 209 160 196 97 210Z" fill={g('flag')}/>
            {logo('translate(177 183) rotate(-9) scale(.77 .71)')}
            <path d="M97 240L115 260 111 287 98 296 102 269ZM209 230L199 254 204 284 213 289 204 262Z" fill={white}/>
          </g>:<>
            {logo('translate(139 182) scale(1.46 1.4)')}
            <path d="M134 222L189 218 182 224 129 227Z" fill={trim} stroke="none"/>
          </>}
        </g>}
        {kit.top===3&&<path d="M162 169L112 139L87 104L125 109L165 138L208 107L232 116L217 145Z" fill={cloth} stroke={trim} strokeWidth="4"/>}
        {kit.top===4&&<path d="M105 240L218 143L188 197L119 290L152 228Z" fill={neon}/>}
        {kit.top===5&&[194,222,250,278,306].map(y=><circle key={y} cx={163} cy={y} r={5} fill={g('metal')}/>)}
        {kit.top===6&&<path d="M115 183L162 228L208 157L162 261Z" fill={dark} stroke={trim}/>}
        {kit.top===7&&<path d="M105 237L208 216L210 229L105 250Z" fill={g('flag')}/>}
        {kit.top===8&&<path d="M107 155L127 277 M212 157L189 276" fill="none" stroke={trim} strokeWidth="6"/>}
      </g></g>
    </g>}
    {camera!=='legs'&&camera!=='shoes'&&<g transform={slim?'translate(22 0) scale(.88 1.03) rotate(-5 157 90)':oval?'rotate(-3 157 90)':'rotate(-6 157 90)'} stroke={ink} strokeWidth="2.1">
      {/* Three-quarter profile. All five silhouettes share the same temples. */}
      <path d={kit.hair===4?'M111 53 128 53 143 84 126 88Z':kit.hair===3?'M107 53L131 45 142 91 122 95 111 76Z':'M118 91L104 96 111 82 96 87 108 69 102 53 131 42 152 77 131 105 130 93 118 103Z'} fill={g('fibre')}/>
      {kit.hair===2&&<>
        <path d="M127 42C78-7 58 76 41 92Q57 94 77 76L59 101Q88 91 96 63Q103 46 126 60Z" fill={g('fibre')}/>
        <path d="M60 79Q88 25 107 34Q90 35 81 59Z M82 71L68 93 73 88Z" fill="#c6f5ff" opacity=".63" stroke="none"/>
        <path d="M113 28 126 37 120 59 106 54Z" fill={neon}/>
      </>}
      {kit.hair===5&&[0,1,2,3,4].map(n=><g key={n}>
        <path d={`M149 32Q${70-n*10} ${-6+n*6} ${87-n*9} 94L${81-n*12} ${168-6*n}`} stroke={ink} strokeWidth={12} fill="none"/>
        <path d={`M149 32Q${70-n*10} ${-6+n*6} ${87-n*9} 94L${81-n*12} ${168-6*n}`} stroke={hair} strokeWidth={10} strokeDasharray="4 4" fill="none"/>
      </g>)}
      {kit.hair===6&&<circle cx="120" cy="30" r="27" fill={g('fibre')}/>}
      <path d={faces[kit.face]} fill={g('face')}/>
      <path d="M140 47L146 58 138 67 154 82 147 83 152 95 163 106 144 99 133 80 121 54Z M174 45L183 53 197 51 203 71 195 64 191 66 181 62 172 72 159 64 164 55 146 55Z" fill="#4a142c" opacity=".51" stroke="none"/>
      <path d="M144 73 162 78 175 74 168 81 162 85ZM183 77L186 68 191 81 186 80ZM175 103L188 101 182 107 180 107Z" fill="#ffe6bd" stroke="none" opacity=".56"/>
      <path d="M137 69C120 51 113 65 124 81Q129 90 140 86" fill={warm}/>
      <path d="M124 68Q126 64 133 72L127 73 133 80Z" fill="#612338" strokeWidth="1.1"/>
      {(kit.accessory===4||kit.model===1&&hasVisor(kit.accessory))&&<path d="M125 87Q116 101 131 103T137 86" stroke="#ffd03a" strokeWidth="3" fill="none"/>}
      <g transform={oval?'translate(-10 -20) scale(1.05 1.30)':slim?'translate(0 11) scale(1 .82)':''}>
      <path d="M143 66Q153 60 162 65L174 72 154 74Z M187 69L199 61 199 67 194 71 188 71Z" fill="#effbff" strokeWidth="1"/>
      <ellipse cx="161" cy="68.5" rx="4.3" ry="5.1" fill="#085e77" strokeWidth="1.5"/>
      <ellipse cx="195" cy="67" rx="3.1" ry="4.2" fill="#085e77" strokeWidth="1.2"/>
      <path d="M143 67L138 63 148 63Q161 57 175 72L158 65 149 65 154 73Z M186 68L199 59 202 60 198 65 199 62Z" fill={ink} strokeWidth=".8"/>
      <path d="M162 68L162 70 M195 66V68" strokeWidth="4"/>
      <circle cx="163" cy="67" r="1.45" stroke="none" fill="white"/>
      <circle cx="196" cy="66" r="1.2" stroke="none" fill="white"/>
      {oval&&<path d="M141 56 149 64 142 62 146 66 138 65 146 69 151 66 M193 61 203 56 197 65Z" strokeWidth="1" fill={ink}/>}
      </g>
      <path d="M141 58L149 53 178 64 163 62 149 57Z M184 62L197 52 201 54 196 56Z" fill={hair} strokeWidth="1.4"/>
      <path d="M187 72L193 82 187 86 180 85 187 84 190 82Z M176 87L179 85 182 87Z" fill="#652533" stroke="none"/>
      {slim?<g>
        <path d="M169 96 181 94 194 95 179 97Z M177 101 188 100 181 103Z" stroke="none" fill="#481529"/>
        <path d="M170 96L188 95" strokeWidth="1.7" stroke="#351929" fill="none"/>
        <path d="M137 70 152 85M135 75 147 87" stroke="#fef3cf" strokeWidth="2" fill="none"/>
      </g>:oval?<g>
        <path d="M162 91L176 90 180 92 185 90 193 91Q181 106 162 91Z" fill="#ab3540" stroke="none"/>
        <path d="M164 92Q179 97 192 91" strokeWidth="1.6" stroke="#491a30" fill="none"/>
        <path d="M174 96 184 95 179 97Z" fill="#ffd7cc" stroke="none"/>
      </g>:<g>
      <path d="M166 93Q182 98 193 91Q189 97 178 98Z" fill="#782639" stroke="none" opacity=".75"/>
      <path d="M164 92Q181 97 193 92M165 91L163 94M176 100Q180 101 185 99" stroke="#351929" fill="none" strokeWidth="1.7"/>
      <path d="M173 95L187 94 182 96Z M148 78L158 81 154 82Z" fill="white" opacity=".77" stroke="none"/>
      </g>}
      <path d="M200 84 197 95 182 110" stroke="#fff4c2" strokeWidth="1.6" fill="none"/>
      <path d="M124 64L115 55Q108 19 152 17Q194 13 201 46L197 53 194 44 179 40 158 45 144 56 140 68 136 62 135 72Z" fill={g('fibre')}/>
      <path d="M116 44L135 47 141 51 120 50ZM118 54L133 53 120 58Z" stroke="none" fill="#a3d8fb" opacity=".58"/>
      {kit.hair===0&&<g>
        <path d="M121 60L96 56 109 50 86 38 116 40 93 19 123 26 113 9 141 23 141 10 151 15 165 4 160 17 194 8 179 20 203 18 198 25 218 31 204 37 211 47 193 43 190 49 184 40 176 52 169 44 146 59 153 46 139 53 116 43Z" fill={g('fibre')}/>
        <path d="M103 24L133 35 118 14 150 35 142 20 157 29 177 15 169 26 193 13 181 26 196 24 182 30 207 32 191 35 203 42 179 34 162 42 167 34 145 42 129 36 141 44 99 38 124 39Z" fill={hair} stroke="none"/>
        <path d="M92 38L124 43 138 50 108 44ZM96 21L132 32 111 30ZM117 12L142 25 144 29ZM140 11L153 21 164 7 156 23 161 21 175 17 157 27ZM180 21L197 16 180 25ZM196 26L218 31 197 30Z"
          fill="#abe2ff" stroke="none" opacity=".83"/>
        <path d="M114 43L131 49 120 47ZM122 27L148 37 137 30 149 35 144 25 158 31 173 25 163 34 187 26 173 35 181 33 162 39 166 32 148 39Z" fill={light} stroke="none" opacity=".39"/>
        <path d="M104 24L118 29M120 15L128 21M173 19L187 12M205 28L216 31" fill="none" stroke="#fff" strokeWidth="1.5"/>
      </g>}
      {kit.hair===1&&<g>
        <path d="M118 63Q106 69 101 55Q92 52 99 39Q91 22 107 22Q111 10 126 17Q133 2 146 11Q159-1 169 11Q182 4 189 16Q201 13 205 25Q220 29 213 39Q219 53 201 54Q196 43 188 49Q180 58 171 48Q160 59 152 50Q147 55 135 53Q125 51 118 63Z" fill={g('fibre')}/>
        {[ [112,34],[125,22],[143,18],[159,17],[178,21],[196,30],[141,39],[161,38],[181,40],[114,48] ].map(([x,y])=><g key={x+'-'+y} transform={`translate(${x} ${y})`}>
          <path d="M-11 0Q-3-15 9-5L3-6 7 0 1-3Q-7-3-3 7Z" stroke="none" fill={light} opacity=".35"/>
          <path d="M-8 5Q-4 14 6 6L2 12Q14 8 7-1" fill={hair} strokeWidth="1.7"/>
        </g>)}
      </g>}
      {kit.hair===2&&<path d="M112 40Q118 7 165 14Q198 14 210 42L201 38 207 53Q186 48 177 32Q153 43 145 61L143 51 138 61Q135 45 160 32L136 42 130 38Z" fill={g('fibre')}/>}
      {kit.hair===3&&<path d="M113 43Q108 11 163 13L175 9 184 16Q209 12 208 43L193 37 191 44 182 38 166 49 168 41 152 51 133 44Z" fill={g('fibre')}/>}
      {kit.hair>=2&&<path d="M120 35Q138 7 181 22L148 22 154 26 136 28 140 30Z M121 38L147 31 135 37Z" stroke="none" fill="#c3e8ff" opacity=".4"/>}
      {kit.hair===4&&<path d="M114 54Q106 18 156 17Q195 13 201 42L178 41 153 45 131 61Z" fill={g('mesh')} stroke="none"/>}
      {(kit.accessory===0||kit.accessory===5)&&<g stroke={kit.accessory===5?trim:ink}>
        <path d="M121 58L146 55 163 57 178 60 203 54 211 57 204 74 196 78 188 76 181 72 175 76 160 81 148 78 139 66 121 62Z" fill={ink}/>
        <path d="M143 60Q159 58 179 63L207 57 202 71 196 75 188 73 181 68 172 76 160 78 151 75Z" fill={g('lens')} strokeWidth="1.6"/>
        <path d="M151 64L162 60 154 70ZM166 75L177 63 173 72 171 69ZM189 67L198 60 192 71Z" fill="white" stroke="none" opacity=".76"/>
        <path d="M154 74L161 74 164 73 171 72 162 77Z M190 72L201 68 197 74Z" fill="#132458" stroke="none"/>
        <path d="M123 59L138 60 145 64" stroke={trim} fill="none" strokeWidth="2"/>
        <path d="M144 59Q167 58 180 62L207 56" stroke="white" fill="none" strokeWidth="2"/>
        <path className="kit-spark" d="M196 58L201 57 204 50 204 56 212 56 205 59 204 65 202 59Z" fill="#fff" stroke="none"/>
      </g>}
      {(sprint||alpine)&&<g stroke="#130f26">
        <path d={sprint?'M120 62Q128 56 146 58L147 65Q130 60 120 65Z':'M119 60Q128 54 146 53L148 72Q133 64 119 66Z'} fill={shield} strokeWidth="2.5"/>
        <path d={sprint?'M132 59L134 61M136 59L138 62':'M130 57L134 64M135 56L139 65'} fill="none" stroke="white" strokeWidth="1.8"/>
        <path d={sprint
          ?'M141 59Q157 58 181 61L207 56Q206 73 197 76C187 79 186 69 181 69S175 80 160 78Q145 76 141 59Z'
          :'M140 56Q142 52 157 53L199 51Q210 51 209 58L206 75Q205 82 196 82C188 82 188 72 181 72S173 84 163 84Q141 83 140 73Z'}
          fill={g('lens')} strokeWidth={sprint?1.7:4}/>
        <path d={sprint?'M143 59Q158 58 181 61L206 56':'M144 56L201 53'} fill="none" stroke="#c7eaff" strokeWidth={sprint?2.4:1.2}/>
        <path d={sprint?'M151 63L160 62 153 73Z M193 61L200 59 194 69Z':'M149 59L160 57 151 78Z M165 57L168 57 161 71Z M193 56L201 55 192 76Z'} fill="white" opacity=".74" stroke="none"/>
      </g>}
      {kit.accessory===2&&<g>
        <path d="M116 47Q170 31 200 39L202 51Q162 47 120 61Z" fill={neon}/>
        {logo('translate(167 40) rotate(-5) scale(.38 .43)',ink)}
      </g>}
      {kit.accessory===3&&<g>
        <path d="M119 69Q110 4 166 9Q201 7 207 49" stroke={dark} strokeWidth="9" fill="none"/>
        <path d="M119 64Q112 2 165 7Q197 6 205 33" stroke={trim} strokeWidth="2.8" fill="none"/>
        <ellipse cx="124" cy="73" rx="16" ry="21" fill={dark}/>
        <ellipse cx="120" cy="73" rx="12" ry="16" fill={neon}/>
        {logo('translate(114 69) rotate(-6) scale(.36 .43)',ink)}
      </g>}
    </g>}
  </svg>;
}
