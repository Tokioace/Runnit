import { useId } from 'react';

// Separate contours in the canonical 708 × 440 artwork. The intro uses the
// same face, visor and hair in the sprint rig and the close-up portraits.
const contours = {
  Zak: 'M 53 440 C 25 403 25 380 31 353 Q 19 307 36 288 Q 57 259 87 252 Q 105 215 174 240 L 176 233 169 236 171 224 160 231 164 221 149 222 155 212 144 212 152 202 136 202 146 192 130 183 158 173 141 167 158 164 140 146 168 148 157 128 185 134 178 125 194 129 186 112 214 126 205 109 226 119 224 103 247 121 254 109 264 130 277 122 271 138 296 137 288 147 306 156 295 163 310 180 299 179 310 197 299 193 304 204 294 199 300 210 291 207 292 217 287 211 277 232 272 245 264 252 251 251 245 276 Q 281 286 295 312 Q 344 321 354 357 Q 401 375 417 440 Z',
  Zoe: 'M 416 440 Q 412 398 366 375 L 361 353 351 354 332 335 Q 327 307 378 214 Q 406 157 428 149 Q 439 120 511 144 L 517 152 Q 568 150 588 199 L 597 210 605 259 600 273 594 260 590 223 585 211 583 236 577 240 569 259 Q 589 293 557 286 L 570 308 Q 587 313 591 328 Q 627 331 647 370 Q 695 393 705 440 Z',
};
export type CoachName = keyof typeof contours;

export default function Mascot({ name, className, head = false }: {
  name: CoachName;
  className?: string;
  head?: boolean;
}) {
  const clip = useId();
  const view = name === 'Zak' ? '12 95 400 345' : '330 95 400 345';
  const face = name === 'Zak' ? '127 96 190 166' : '389 125 219 166';
  const braids = head && name === 'Zoe'
    ? 'M 396 264 Q 405 165 447 144 Q 503 120 519 153 H 606 V 292 H 482 L 482 255 L 450 276 L 458 262 L 414 285 L 435 251 Z'
    : null;
  return <svg className={className} viewBox={head ? face : view} role="img" aria-label={name}>
    <defs>
      <clipPath id={clip}><path d={contours[name]} /></clipPath>
      {braids && <clipPath id={clip + 'hair'}><path d={braids}/></clipPath>}
    </defs>
    <g clipPath={braids ? `url(#${clip}hair)` : undefined}>
      <image href="/runnit-legends-hero.webp" width="708" height="440" clipPath={`url(#${clip})`} />
    </g>
  </svg>;
}
