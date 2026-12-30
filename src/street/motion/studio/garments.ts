import {legacyPortrait} from './legacyPortrait.ts';
import { choices, type Look } from '../settings.ts';

// Original adult athlete albedos, packed in the six existing skin tones.
// Only Studio and an enlarged replay request them. Keep the synchronous
// painted version for a missing asset, delayed decode or older WebView.
const portraits:(HTMLImageElement|undefined)[]=[];
const pending:(Promise<boolean>|undefined)[]=[];
export function preparePortrait(id:number):Promise<boolean>{
  if(id!==0&&id!==1)return Promise.resolve(false);
  if(portraits[id])return Promise.resolve(true);
  if(pending[id])return pending[id];
  if(typeof Image==='undefined')return Promise.resolve(false);
  let timer:ReturnType<typeof setTimeout>;
  async function load(){
    const image=new Image();
    image.src='/street/athlete-'+(id?'split':'track')+'.webp';
    await image.decode();
    if(image.naturalWidth!==960||image.naturalHeight!==1920)throw Error('Unexpected portrait layout');
    return image;
  }
  const limit=new Promise<undefined>(resolve=>{timer=setTimeout(()=>resolve(undefined),1800);});
  // Only the winner may publish. A late decode cannot replace a retry.
  pending[id]=Promise.race([load(),limit]).then(image=>{
    if(image)portraits[id]=image;
    return !!image;
  },()=>false).finally(()=>{clearTimeout(timer);pending[id]=undefined;});
  return pending[id];
}

// Offline catalogue and glTF exports still require both coach sheets.
let pair:Promise<boolean>|undefined;
export function preparePortraits():Promise<boolean>{
  return pair??=Promise.all([0,1].map(preparePortrait)).then(ready=>ready.every(Boolean))
    .finally(()=>{pair=undefined;});
}

// Live UVs occupy four 512px quadrants. The catalogue still draws only
// the requested item at its own lower resolution on a separate canvas.
export const tiles={head:[0,0], chest:[512,0], sleeves:[0,512], lower:[512,512]} as const;
type Tile=keyof typeof tiles;
const printOnDark=(look:Look)=>look.fabric!==1;
export function changedTiles(look:Look,last?:Look):Tile[]{
  const result:Tile[]=[];
  const colour=!last||last.fabric!==look.fabric||last.accent!==look.accent;
  if(!last||last.model!==look.model||last.face!==look.face||last.skin!==look.skin||
    last.tint!==look.tint)result.push('head');
  if(colour||last.top!==look.top||(look.top===3&&last.model!==look.model))result.push('chest','sleeves');
  if(colour||last.legs!==look.legs||last.shoes!==look.shoes)result.push('lower');
  return result;
}

// Five original patterns share a single atlas. Each cut wraps at the spine
// of its mesh (angle ±π). Separate painted panels follow the body when posed.
export function paint(ctx: CanvasRenderingContext2D, look: Look, sample?:'face'|'top'|'legs'|'shoes', tile?:Tile, usePortrait=true) {
  const {top, legs} = look;
  const face=legacyPortrait[look.face].tile;
  const female=look.model===1;
  const skin=choices.skin[look.skin], trim=choices.accent[look.accent], fabric=choices.fabric[look.fabric];
  const ink='#061228', white='#edfaff', bright='#fff', hair=choices.tint[look.tint];
  const print=printOnDark(look)?white:ink;
  const scale=ctx.canvas.width/(tile?512:1024);
  const [ox,oy]=tile?tiles[tile]:[0,0];
  function origin(x:number,y:number){
    ctx.setTransform(scale,0,0,scale,(x-ox)*scale,(y-oy)*scale);
  }
  function panel(x:number,y:number,color:string) {
    origin(x,y);
    ctx.fillStyle=color;
    ctx.fillRect(0,0,512,512);
  }
  function path(shape:string,color:string,width=0){
    const p=new Path2D(shape);
    ctx.lineWidth=width; ctx.strokeStyle=ctx.fillStyle=color;
    if(width)ctx.stroke(p);else ctx.fill(p);
  }
  function oval(x:number,y:number,r:number,h:number,color:string|CanvasGradient){
    ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,r,h,0,0,Math.PI*2);ctx.fill();
  }
  function mark(x:number,y:number,size:number,color=white) {
    ctx.save();ctx.translate(x,y);ctx.scale(size,size);
    path('M-42 -24 H25 Q57 -21 38 -5 L15 5 L35 24 H12 L-5 3 L22 -9 L22 -11 H-8 L-27 24 H-46 L-23 -13Z',color);
    ctx.restore();
  }
  function check(x:number,y:number,s:number,n:number,color=white){
    ctx.save();ctx.translate(x,y);ctx.transform(1,0,-.28,1,0,0);
    ctx.fillStyle=color;
    for(let i=0;i<n;i++)ctx.fillRect(s*i,s*(i%2),s,s);
    ctx.restore();
  }
  if(sample){
    ctx.resetTransform();
    ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
  }
  if(tile==='head'){
    portrait();
  }else if(tile==='chest')upper();
  else if(tile==='sleeves')sleeves();
  else if(tile==='lower'){lower();footwear();}
  else{
    if(!sample||sample==='face')portrait();
    if(!sample||sample==='top'){upper();sleeves();}
    if(!sample||sample==='legs')lower();
    if(!sample||sample==='shoes')footwear();
  }
  // Reserve the bottom quarter of the trouser panel for a wrap-around
  // shoe pattern. Toe at the centre, heel at the two matching edges.
  function footwear(){
    origin(512,896);
    const high=[2,4,6].includes(look.shoes);
    const shell=['#94abc6',white,fabric,white,ink,trim,white][look.shoes];
    const dark=shell===ink||(shell===fabric&&look.fabric!==1);
    const line=dark?white:ink;
    ctx.save();
    ctx.beginPath();ctx.rect(0,0,512,128);ctx.clip();
    ctx.fillStyle=shell;ctx.fillRect(0,0,512,128);
    for(const side of [-1,1]){
      ctx.save();ctx.translate(side===1?0:512,0);ctx.scale(side,1);
      path('M0 0H82L57 41L32 54L59 94L91 117H0Z',ink);
      path('M0 17H56L44 25H0Z M0 32H41L34 38H0Z',trim);
      path('M0 50L48 109L146 77L127 99L69 126H0Z',fabric);
      path('M0 57L47 109L98 94L60 112L36 113Z',trim);
      path('M140 0H207L234 51L200 75L173 126H161L186 59Z',dark?'#82b2e14a':'#24375b4f');
      path('M134 0L175 57L145 115L189 61L166 0Z',line);
      path('M160 0L183 53L189 44Z',trim);
      path('M161 128Q206 84 257 88V128Z',dark?'#00142aa6':'#41587255');
      path('M162 126Q209 80 258 85',line,2);
      ctx.setLineDash([3,3]);
      path('M160 119Q205 75 258 80 M85 0L57 48L78 78 M55 96L111 82',line,1.3);
      ctx.restore();
    }
    const y=high?53:43;
    for(const x of [104,408]){
      mark(x+1,y+3,.76,ink);
      mark(x,y,.76,line);
      path('M'+(x-30)+' '+(y+24)+'l42 -6 -10 7h-35Z',trim);
    }
    ctx.restore();
  }
  function portrait(){
    panel(0,0,skin);
    const atlas=usePortrait&&portraits[look.model];
    if(atlas){
      // Iris centres fall at U=.38/.62 and the lip seam at V=.765.
      // The inset leaves plain skin at the scalp and behind both ears.
      // Each face occupies two rows of three tones. A 320px inset
      // trims only the neutral border, preserving the original texel size.
      const x=look.skin%3*320,y=(2*face+Math.floor(look.skin/3))*320;
      ctx.drawImage(atlas,x,y,320,320,96,160,320,320);
      return;
    }
    // Match portraitU in mesh.ts. Keep the doubled brush width inside
    // the head tile when painting the entire atlas at once.
    ctx.save();
    ctx.beginPath();ctx.rect(0,0,512,512);ctx.clip();
    ctx.translate(-256,0);ctx.scale(2,1);
    // Paint bounce and occlusion into the albedo of the orbital ridge,
    // nostrils, lips, temples and cheekbones. No screen-space filters.
    function airbrush(x:number,y:number,rx:number,ry:number,hue:string){
      ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);
      const color=ctx.createRadialGradient(0,0,0,0,0,1);
      color.addColorStop(0,hue);color.addColorStop(1,hue.slice(0,7)+'00');
      ctx.fillStyle=color;ctx.fillRect(-1,-1,2,2);
      ctx.restore();
    }
    const deep=look.skin>=3;
    const bounce=deep?'#ef935f':'#ffd09b';
    airbrush(256,126,185,93,'#61152d60');
    airbrush(251,184,80,68,bounce+(deep?'28':'16'));
    airbrush(251,362,49,26,bounce+(deep?'1b':'15'));
    // The geometry already shades the underside of the tip. Use warm
    // reflected light between the nostrils, not a second cast shadow.
    airbrush(256,338,10,10,bounce+(deep?'66':'84'));
    airbrush(252,285,8,47,bounce+(deep?'4a':'39'));
    airbrush(254,317,10,9,bounce+'67');
    airbrush(261,347,22,10,bounce+'29');
    airbrush(256,female?413:408,27,11,'#47132852');
    airbrush(256,443,34,25,bounce+'42');
    for(const side of [-1,1]){
      ctx.save();ctx.translate(256,0);ctx.scale(side,1);
      airbrush(88,276,51,95,'#51172e65');
      airbrush(48,302,47,45,'#ee634531');
      airbrush(42,292,40,22,bounce+'2b');
      airbrush(38,246,54,39,'#48122e63');
      // Lift just one arch. Keep the lower edge close to the eye on
      // the leading side so the expression reads even on a small badge.
      const lift=side===1?[11,13,8][face]:[2,7,3][face];
      ctx.save();
      // Let the inner brow follow the smile instead of pinching the bridge.
      const relaxed=female && face!==1;
      ctx.translate(32,(relaxed?220:224)-lift);
      ctx.transform(1,[.1,.19,.035][face]+(relaxed?.125:0),0,face===0?1.26:1.1,0,0);
      ctx.translate(-32,-226);
      const brow=female
        ? 'M11 231C19 228 33 214 48 213Q59 211 72 224Q56 213 45 220C34 223 21 235 12 236Z'
        : 'M11 227Q27 223 47 211Q56 207 72 221L54 217C40 219 25 234 12 236Z';
      path(brow,hair);
      // Even with dyed hair the root of the brow is dark. Leave
      // some reflected colour in the tail to follow the selected tint.
      const root=ctx.createLinearGradient(13,220,67,220);
      root.addColorStop(0,'#1c1028e5');
      root.addColorStop(.64,'#21152bbf');
      root.addColorStop(1,'#29162586');
      ctx.fillStyle=root;
      ctx.fill(new Path2D(brow));
      path('M17 229Q31 223 43 216L27 226Z',deep?'#fbd2b676':'#ffdfca45');
      if(deep)path('M14 234 Q36 226 48 218 L40 224Z','#ffb18a57');
      if(!female&&face===0&&side===1)path('M45 209L50 208 46 221 43 222Z',skin);
      ctx.restore();

      // Keep the iris inside the eyelids. A catchlight on the same side
      // of both pupils anchors the eyes to the single studio key light.
      ctx.save();
      // Anchor each cut on the iris. The open oval and the swept narrow
      // lid change expression without moving the gaze towards the temples.
      ctx.translate(32,female?248:252);
      ctx.transform([1.02,1,1.05][face],[.04,.10,-.08][face],0,[1.15,1.42,1.24][face],0,0);
      ctx.translate(-32,-254);
      const opening=new Path2D(female
        ? 'M10 261C19 243 38 241 55 246C47 267 26 275 10 261Z'
        : 'M11 261Q25 240 55 247Q37 277 11 261Z');
      ctx.save();
      ctx.clip(opening);
      const sclera=ctx.createLinearGradient(0,245,0,268);
      sclera.addColorStop(0,'#ada3b6');sclera.addColorStop(.58,'#fcf3ec');sclera.addColorStop(1,'#c7daee');
      ctx.fillStyle=sclera;ctx.fillRect(8,242,51,31);
      const iris=(face===1?12:11)+(female?1:0);
      const x=32+side*.8;
      // The lower iris catches the studio bounce. Keep a dark outer ring
      // so the colour stays distinct from the white at portrait scale.
      const pigment=ctx.createRadialGradient(x,258,1,x,254,12);
      pigment.addColorStop(0,face===1?'#9ce3d6':'#efad62');
      pigment.addColorStop(.48,face===1?'#48b3b9':'#ce8640');
      pigment.addColorStop(.78,face===1?'#287381':'#8c512c');
      pigment.addColorStop(1,face===1?'#122940':'#38202a');
      oval(x,254,iris,13,ink);
      oval(x,254,iris-1,11.8,pigment);
      oval(x,253,iris-4,9,ink);
      const shadow=ctx.createLinearGradient(30,245,32,257);
      shadow.addColorStop(0,'#24152b99');
      shadow.addColorStop(.55,'#1b153038');
      shadow.addColorStop(1,'#1b153000');
      ctx.fillStyle=shadow;ctx.fillRect(8,242,51,31);
      // Undo the mirror for the curved reflection only. Both corneas
      // reflect the same light from the upper left.
      ctx.translate(x,253);ctx.scale(side,1);
      const gleam=ctx.createRadialGradient(-4,-2,1.4,-4,-2,7.8);
      gleam.addColorStop(0,bright);
      gleam.addColorStop(.46,'#e7faffbc');
      gleam.addColorStop(1,'#bde9ff16');
      ctx.fillStyle=gleam;
      ctx.fill(new Path2D('M-7 -1.5C-7 -5.3 -2.2 -6 3.8 -3.4Q-.6 -3.7 -1.7 -1.1C-3 1.8 -7 1.4 -7 -1.5Z'));
      ctx.restore();
      path(female
        ? 'M9 263Q17 238 52 241L67 235 58 243 65 241 54 248Q24 241 9 263Z'
        : 'M9 263Q19 238 59 243L53 249Q25 242 9 263Z',ink);
      path('M21 266Q37 271 53 249Q42 271 21 266Z','#40152bcc');
      path('M18 248Q34 233 55 236Q35 229 18 248Z','#43112865');
      ctx.restore();

      path('M28 277Q45 275 54 266Q48 276 28 277Z','#91354d7a');
      path('M33 285Q45 281 56 280L41 285Z','#ffdfb72a');
      if(!female&&face===0)path('M45 291L67 278L61 286L53 291L60 292L47 301L52 294Z','#fff0d974');
      airbrush(12,333,6.6,4.2,'#4e14218e');
      path('M7 336Q11 332 16 335Q15 328 7 336Z','#381224be');
      ctx.restore();
    }

    // Keep the lips centred on the sculpted crease. Lift the cheek and
    // the corner on the same side as the higher brow.
    const corner=[368,374,371][face];
    const end=' 296 '+corner;
    airbrush(216,383,10,10,'#63203246');
    airbrush(296,corner,11,13,'#59132976');
    airbrush(302,corner-13,13,10,bounce+'34');
    path('M289 '+(corner+7)+'Q296 '+corner+' 297 '+(corner-7)+'Q301 '+corner+' 289 '+(corner+7)+'Z','#511224b3');
    if(female){
      path('M215 381C235 386 241 376 249 379L256 382C266 375 272 386'+end+
        'C278 412 236 419 215 381Z',deep?'#a22546df':'#bf3151cf');
      path('M215 381Q250 402'+end+'Q259 389 215 381Z','#69132d9c');
      path('M240 399Q257 402 271 394Q258 406 240 399Z','#ffc1b5c7');
    }else{
      path('M216 383Q239 383 248 382L255 384C267 380 275 385'+end+
        'C278 405 238 411 216 383Z','#982e407a');
      path('M241 398Q258 399 270 393Q257 403 241 398Z','#ffd4ad96');
    }
    // A narrow glint under the upper lip, shaded towards both corners.
    // Clipping follows the change of curvature across all three cuts.
    const smile=new Path2D(female
      ? 'M215 381C243 392 269 390'+end+'C278 399 237 408 215 381Z'
      : 'M216 383C240 392 270 391'+end+'C277 397 239 402 216 383Z');
    ctx.save();
    ctx.fillStyle='#380f20';
    ctx.fill(smile);
    ctx.clip(smile);
    const enamel=ctx.createLinearGradient(233,390,281,390);
    enamel.addColorStop(0,'#89404a');
    enamel.addColorStop(.41,'#ffe9d0');
    enamel.addColorStop(.66,'#ffecdb');
    enamel.addColorStop(1,'#823747');
    ctx.fillStyle=enamel;
    ctx.fill(new Path2D(female
      ? 'M233 387Q254 399 281 382V364H233Z'
      : 'M236 387Q255 395 279 382V364H236Z'));
    ctx.restore();
    ctx.restore();
  }

  // The hoodie uses the same knit as the other tops in the shader.
  // Paint only the larger sewn features here, including the shadow of
  // the lining and the raised lip around the kangaroo pocket.
  function hoodie(){
    const shadow='#03071a99';
    const stitch='#deedff6a';
    const collar=ctx.createLinearGradient(0,60,0,180);
    collar.addColorStop(0,'#030716a6');
    collar.addColorStop(1,'#03071600');
    ctx.fillStyle=collar;
    ctx.fillRect(0,0,512,180);
    if(female){
      // Ribbing at the short hem, above the exposed waistband.
      path('M0 456H512V512H0Z',shadow);
      path('M0 461H512',stitch,1.5);
    }else{
      path('M216 312H296Q304 373 336 420L332 489H180L176 420Q208 373 216 312Z',shadow);
      path('M218 316H294Q302 375 334 422L330 484H182L178 422Q210 375 218 316Z',fabric);
      path('M220 319H292','#cce8ff5c',2);
    }
    for(const side of [-1,1]){
      ctx.save();ctx.translate(256,0);ctx.scale(side,1);
      // Shoulder yoke and a narrow flash that tapers across the chest.
      path('M57 0H140L96 98Q83 187 112 245L70 214Q93 135 57 0Z',shadow);
      path('M80 0H115L101 129L79 182Q88 95 80 0Z',trim);
      if(female)ctx.scale(1,1.36);
      path('M93 121Q56 127 3 158Q50 145 81 182Z',trim);
      path('M93 121Q56 127 3 158',stitch,1.6);
      if(female){ctx.restore();continue;}
      path('M44 299Q112 275 130 215Q114 282 44 299 M49 458L111 439L122 448Z','#0708195c');
      // Curved, bound pocket opening with parallel topstitching.
      const lip='M39 313Q47 374 79 421';
      path(lip,ink,12);
      path(lip,trim,6.5);
      path('M36 314Q44 375 76 422',stitch,1.3);
      ctx.setLineDash([3,3]);
      path('M31 316Q39 377 71 424V483 M0 324H33 M0 475H71',stitch,1.35);
      ctx.restore();
    }
  }
  function upper(){
    panel(512,0,fabric);
    if(top===0) {
      // Zip-up shell. Cut on the bias with reflective taped seams.
      path('M198 0H314L278 85L256 125L235 80Z',ink);
      for(const side of [-1,1]){
        ctx.save();ctx.translate(256,0);ctx.scale(side,1);
        path('M54 0H161L120 390L74 426L52 425L89 208L66 130Z',ink);
        path('M90 0H170L122 192L94 86Z',white);
        path('M91 13 L105 36 L64 162 L62 135Z',trim);
        path('M18 281L29 219L104 148L127 128L113 170Z',white);
        path('M18 281L31 251L114 165L91 208L40 271L29 314Z',trim);
        path('M103 217L143 113L98 396L79 471L50 483L70 398Z',ink);
        path('M36 297L74 426',ink,9);path('M36 297L74 426',white,2);
        path('M39 312L44 326',trim,4);
        path('M82 287L56 498L81 462',trim,2);
        ctx.restore();
      }
      path('M255 73L255 512',ink,9);
      path('M255 73L255 512',white,2);
      ctx.setLineDash([3,5]);path('M255 73L255 512',ink,3);ctx.setLineDash([]);
      // Bias-cut shoulder inserts and a reflective chest print.
      path('M198 0H314L290 58L257 103L224 58Z',white);
      path('M211 0H301L271 39L257 80L243 39Z',ink);
      path('M210 75L235 121L202 112L168 60L201 90Z',trim);
      path('M256 86V148',ink,12);
      path('M256 87V134',white,6);
      path('M256 93V119',trim,2);
      mark(301,140,.63,print);
    } else if(top===1) {
      mark(256,182,1.12,print);
      path('M211 231L305 208L294 230Z',trim);
      path('M92 76L159 159L198 395L99 268 M420 76L353 159L314 395L413 268',ink);
      path('M93 72L164 145L177 210L109 163 M419 72L348 145L335 210L403 163',trim);
    } else if(top===3) {
      hoodie();
      return;
    } else if(top===4){
      path('M0 0H512V296L342 136L179 391L0 296Z',white);
      path('M108 0H194L242 146L180 354L96 212Z M404 0H318L295 104L342 131L404 178Z',ink);
      path('M159 340L336 103L256 263L211 395L247 259Z M303 11L326 22L290 103Z',trim);
      path('M255 73L255 512',ink,9);path('M255 73L255 512',white,2);
      mark(295,129,.54,ink);
    } else if(top===5){
      for(const x of [198,314]) {
        path('M'+x+' 374l-21 92',ink,14);path('M'+x+' 374l-21 92',white,5);
      }
      path('M256 0V512',ink,12);
      path('M256 0V512',white,3);
      mark(303,162,.72,trim);
      mark(300,157,.68,print);
      path('M175 486H333',trim,8);
    } else if(top===6){
      path('M104 0L208 59L256 124L304 59L408 0L366 311L328 276L373 512H139L184 276L146 311Z',ink);
      for(const sign of [-1,1]){
        ctx.save();ctx.translate(256,0);ctx.scale(sign,1);
        path('M0 118L88 26L56 116L16 172L84 97L58 313L26 391L58 174L0 209Z',trim);
        path('M47 69L64 125L38 102L6 130Z',white);
        ctx.restore();
      }
      mark(256,251,.8);
    } else if(top===7){
      // Return the chest stripe behind both shoulders. Its height must
      // match at x=0 and x=512, where the atlas wraps down the spine.
      path('M0 0H512V349L423 170L87 253L0 349Z',white);
      path('M0 276L87 180L423 97L512 276V324L423 145L87 228L0 324Z',trim);
      path('M0 276L87 180L423 97L512 276V284L423 105L87 188L0 284Z',ink);
      mark(255,123,.74,ink);check(204,258,16,7);
      path('M130 389L266 459L164 391 M356 352L278 414L351 388',trim);
    } else if(top===8){
      for(const x of [162,174,338,350])path('M'+x+' 0V512',trim,6);
      path('M207 166L236 150H250V334H225V186L207 191Z M260 150H308L286 215L314 239V334H261V296H288V251L266 230L285 183H260Z',print);
      mark(255,109,.72,trim);check(216,363,14,7);
    } else {
      path('M65 269L421 115V173L65 326Z',ink);
      path('M66 321L420 167V185L66 345Z',trim);
      mark(294,131,.59,print);
      check(192,244,9,5);
      path('M103 23L173 42L219 150L121 60 M409 23L339 42L293 150L391 60',white);
    }
    path('M115 477L202 490L167 488L226 458 M306 467L399 436L375 468 M130 305L195 346L159 338 M372 232L333 247L365 252','#000f353a');
    path('M133 484L200 495L155 485 M325 483L395 464L378 475 M123 315L181 351L152 342','#ffffff47');
    backPrint();
  }
  function backPrint(){
    // Both halves of the transfer belong to the shirt. Its left edge
    // shares the atlas with the back of the head in a full repaint.
    ctx.save();
    ctx.beginPath();ctx.rect(0,0,512,512);ctx.clip();
    const transfer=top===4||top===7?ink:print;
    for(const x of [0,512]){
      mark(x,196,1.1,transfer);
      check(x-21,243,9,6,transfer);
    }
    ctx.restore();
  }
  function sleeves(){
    panel(0,512,top===0||top===5?white:top===6?ink:fabric);
    if(top===3){
      for(const side of [-1,1]){
        ctx.save();ctx.translate(256,0);ctx.scale(side,1);
        path('M0 0H256V196Q119 94 0 171Z','#04081566');
        path('M0 69Q119 20 256 118V182Q119 82 0 138Z',trim);
        path('M0 69Q119 20 256 118','#d3ecff77',3);
        if(female){
          path('M0 365Q140 331 256 380V435Q140 386 0 420Z',trim);
          path('M0 365Q140 331 256 380','#000515a3',5);
          path('M0 473H256V512H0Z',trim);
        }else{
          path('M0 459H256V512H0Z',white);
        }
        ctx.setLineDash([4,4]);
        path('M0 149Q119 93 256 193 M0 449H256','#bdcce68f',2);
        ctx.restore();
      }
      // The mesh orients this one transfer towards each outer shoulder.
      ctx.save();ctx.translate(256,female?247:282);ctx.scale(1.03,female?1.77:2.75);
      mark(0,1,1,'#04081a99');
      mark(0,0,1,print);
      ctx.restore();
      return;
    }
    for(const side of [-1,1]){
      ctx.save();ctx.translate(256,0);ctx.scale(side,1);
      if(top===5) {
        path('M0 409H256V512H0Z',ink);
        path('M0 433H256V448H0Z M0 472H256V487H0Z',trim);
        check(80,85,20,5);ctx.restore();continue;
      }
      if(top===0) {
        path('M75 0L114 29L159 212L108 298L89 411L33 442L122 179Z','#57739c55');
        path('M32 29L190 29L98 91L75 86L128 53L64 68Z',fabric);
        path('M142 66L128 83L74 266L132 150Z',trim);
        path('M110 149L153 110L120 188L101 187L68 251Z',ink);
        path('M56 302L208 235L174 268L52 326Z',fabric);
        path('M61 333L200 272L181 291L67 350Z',trim);
        path('M52 468L213 442L256 512H0Z',ink);
        mark(132,202,.62,ink);
        path('M37 185L93 241L36 207 M142 418L191 451L52 481Z','#0017384a');
        ctx.restore();continue;
      }
      path('M26 0H155L162 228L101 192L96 289L77 168Z',fabric);
      path('M96 80L148 113L149 169L119 147L109 176Z',trim);
      path('M57 281L165 221L111 406L53 445L87 346Z',ink);
      path('M81 396L145 258L146 314L94 405Z',trim);
      path('M37 185L93 241L36 207 M142 418L191 451L52 481Z','#0017384a');
      mark(125,68,.65,print);
      ctx.restore();
    }
  }
  function lower(){
    panel(512,512,[2,3,4,6].includes(legs)?fabric:'#0c1530');
    ctx.scale(1,.75);
    if(legs===2){
      // A shaped side panel, piping, pocket zipper and ankle flashes.
      // Keep graphics clear of the seam where both legs turn inward.
      for(const side of [-1,1]){
        ctx.save();ctx.translate(256,0);ctx.scale(side,1);
        path('M82 0L134 0L160 123L128 284L151 512H104L78 322L97 240L122 131Z',ink);
        path('M91 0L115 0L147 126L90 288L112 164L95 185L122 116Z',trim);
        path('M61 18L96 103L91 107L56 22Z M127 309L146 468L138 472L116 347Z',ink);
        path('M61 30L85 87 M78 140L63 228L85 185L57 308',print,2.4);
        path('M60 26L65 23L72 42L67 45Z M92 324L121 297L108 338L123 330L109 397Z',trim);
        check(117,456,7,6);
        ctx.restore();
      }
      return;
    }
    if(legs>=3){
      for(const side of [-1,1]){
        ctx.save();ctx.translate(256,0);ctx.scale(side,1);
        if(legs===3){
          path('M106 0H154L90 512H53L113 212L69 288Z',trim);
          path('M154 0H193L120 512H114L162 82Z',white);
        }else if(legs===4){
          path('M87 0H114L156 506H112L78 163Z',ink);
          path('M144 294L76 351L102 354L45 426L97 396L125 422L89 383L119 345Z',trim);
          check(100,421,8,7);
        }else if(legs===5||legs===7){
          path('M83 0L136 111L75 214L99 197L29 339L73 185L56 209L101 113Z',trim);
          path('M70 509L48 371L139 264L95 377L122 362Z',legs===7?white:fabric);
        }else{
          path('M84 0H168V512H84Z',ink);
          path('M104 0H121V512H104Z M132 0H141V512H132Z',trim);
          path('M0 452H256V472H0Z',white);
        }
        ctx.restore();
      }
      mark(256,143,legs===6?.92:.56,legs===7?trim:print);
      return;
    }
    if(legs===0){
      for(const side of [-1,1]){
        ctx.save();ctx.translate(256,0);ctx.scale(side,1);
        path('M69 0H246L157 99L169 190L86 312L121 202L53 212L104 156Z',fabric);
        path('M95 74L132 51L93 239L134 184L27 349L75 255L56 262L95 98Z','#849fc476');
        path('M81 91L69 178L101 148L35 251L64 232L44 310',trim,2);
        path('M153 305L104 346L67 424L131 343Z','#7393b68c');
        ctx.restore();
      }
      return;
    }
    for(const side of [-1,1]){
      ctx.save();ctx.translate(256,0);ctx.scale(side,1);
      path('M69 0H246L157 99L169 190L86 312L121 202L53 212L104 156Z',fabric);
      path('M108 0H157L106 145L152 120L60 249L89 182L62 192L125 51Z',white);
      path('M108 14L83 116L121 78L79 174L46 174L77 135L45 150Z',trim);
      path('M150 274L49 443L138 377L168 294Z',fabric);
      path('M139 272L119 303L62 340L141 315Z',trim);
      path('M75 439L121 392L93 428 M36 225L110 197L52 223Z','#d4e5ff45');
      check(113,28,11,5);
      ctx.restore();
    }
    mark(256,113,.68);
    path('M226 142L286 131L283 143Z',trim);
  }
}
