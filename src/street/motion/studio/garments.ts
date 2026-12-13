import { choices, type Look } from '../settings';

// Four original 512 px patterns share one atlas. Each cut wraps at the spine
// of its mesh (angle ±π). Separate painted panels follow the body when posed.
export function paint(ctx: CanvasRenderingContext2D, look: Look) {
  const {face, top, legs} = look;
  const skin=choices.skin[look.skin], trim=choices.accent[look.accent], fabric=choices.fabric[look.fabric];
  const ink='#061228', white='#edfaff', bright='#fff', hair=choices.tint[look.tint];
  const print=look.fabric===1?ink:white;
  function panel(x:number,y:number,color:string) {
    ctx.setTransform(1,0,0,1,x,y);
    ctx.fillStyle=color;
    ctx.fillRect(0,0,512,512);
  }
  function path(shape:string,color:string,width=0){
    const p=new Path2D(shape);
    ctx.lineWidth=width; ctx.strokeStyle=ctx.fillStyle=color;
    if(width)ctx.stroke(p);else ctx.fill(p);
  }
  function oval(x:number,y:number,r:number,h:number,color:string){
    ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,r,h,0,0,Math.PI*2);ctx.fill();
  }
  function mark(x:number,y:number,size:number,color=white) {
    ctx.save();ctx.translate(x,y);ctx.scale(size,size);
    path('M-42 -24 H25 Q57 -21 38 -5 L15 5 L35 24 H12 L-5 3 L22 -9 L22 -11 H-8 L-27 24 H-46 L-23 -13Z',color);
    ctx.restore();
  }
  function check(x:number,y:number,s:number,n:number){
    ctx.save();ctx.translate(x,y);ctx.transform(1,0,-.28,1,0,0);
    ctx.fillStyle=white;
    for(let i=0;i<n;i++)ctx.fillRect(s*i,s*(i%2),s,s);
    ctx.restore();
  }
  panel(0,0,skin);
  // Eye sockets, brow, highlights, cheek contour. The mesh models brow,
  // bridge, philtrum, malar plane and chin independently of these features.
  for(const side of [-1,1]){
    ctx.save();ctx.translate(256,0);ctx.scale(side,1);
    const shade=ctx.createRadialGradient(35,244,1,35,244,44);
    shade.addColorStop(0,'#2c061b94');shade.addColorStop(.85,'#63161300');
    ctx.fillStyle=shade;ctx.fillRect(0,194,88,102);
    path('M9 244 Q25 216 55 223 L65 219 Q61 256 38 257 L15 255Z','#3c061835');
    path('M10 224 L12 212 Q31 206 54 193 L71 204 L52 202 L33 215Z',hair);
    path('M11 249 Q26 231 55 232 Q36 274 11 249','#eeeaff');
    const iris=face===2?9:10;
    oval(32,245,iris,13,ink);
    oval(32,245,iris-2,11,face===1?'#356f79':'#905738');
    oval(32,242,iris-4,9,ink);
    oval(27,244,3.1,2.6,bright);
    oval(36,250,1.5,2,'#fffa');
    path('M8 252 Q15 233 61 224 L53 234 Q25 237 8 252',ink);
    path('M18 254 Q35 266 50 248 Q40 269 18 254','#371622');
    path('M17 269 L41 265 L30 270','#7b304658');
    path('M2 326 Q8 318 17 321 Q15 313 9 315Z','#321020ad');
    path('M59 276 L80 254 L63 317 L30 366Z','#f8645624');
    ctx.restore();
  }
  path('M241 360 Q253 353 257 357 Q266 352 283 357 Q269 376 252 369Z','#7c253572');
  path('M222 356 Q254 359 271 357 L289 348 L275 360 Q247 365 222 356','#390f1be6');
  path('M245 380 Q262 384 272 377 L269 383 L251 385Z','#7d172c60');
  path('M250 369 Q260 367 267 368 L254 372Z','#fff8');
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
    mark(298,128,.48,print);
  } else if(top===1) {
    mark(256,182,1.12,print);
    path('M211 231L305 208L294 230Z',trim);
    path('M92 76L159 159L198 395L99 268 M420 76L353 159L314 395L413 268',ink);
    path('M93 72L164 145L177 210L109 163 M419 72L348 145L335 210L403 163',trim);
  } else {
    path('M65 269L421 115V173L65 326Z',ink);
    path('M66 321L420 167V185L66 345Z',trim);
    mark(294,131,.59,print);
    check(192,244,9,5);
    path('M103 23L173 42L219 150L121 60 M409 23L339 42L293 150L391 60',white);
  }
  path('M115 477L202 490L167 488L226 458 M306 467L399 436L375 468 M130 305L195 346L159 338 M372 232L333 247L365 252','#000f353a');
  path('M133 484L200 495L155 485 M325 483L395 464L378 475 M123 315L181 351L152 342','#ffffff47');
  // Rear panel extends across the UV seam.
  for(const x of [0,512]){
    mark(x,196,1.1,print);
    check(x-21,243,9,6);
  }
  panel(0,512,top===0?white:fabric);
  for(const side of [-1,1]){
    ctx.save();ctx.translate(256,0);ctx.scale(side,1);
    if(top===0) {
      path('M75 0L114 29L159 212L108 298L89 411L33 442L122 179Z','#57739c55');
      path('M142 66L128 83L74 266L132 150Z',trim);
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
  panel(512,512,legs===2?fabric:'#0c1530');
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
