import { useId } from 'react';

// Separate cutouts of the original project artwork. Use a single shared image
// resource to keep faces, equipment and costume colours exactly as illustrated.
const contours = {
  Zak: 'M 53 440 C -25 328 46 226 153 212 L 125 205 149 194 108 175 139 161 100 135 151 147 125 111 174 128 168 104 213 122 217 98 246 123 265 108 266 121 304 120 291 134 306 145 291 150 318 169 292 175 306 193 286 193 295 208 281 204 281 231 274 230 281 246 265 238 249 245 270 260 C 329 264 338 339 386 391 Q 398 406 411 440 Z',
  Zoe: 'M 415 440 Q 409 401 371 363 L 384 338 365 342 386 306 365 321 382 278 358 312 Q 369 253 406 202 Q 365 252 348 305 Q 342 263 387 191 C 401 158 454 114 513 126 Q 549 124 568 171 L 577 166 601 185 608 210 588 218 578 214 Q 577 248 550 278 L 598 289 Q 643 306 658 355 Q 696 383 705 440 Z',
};
export type CoachName = keyof typeof contours;
export default function Mascot({ name, className }: { name: CoachName; className?: string }) {
  const clip = useId();
  return <svg className={className} viewBox={name === 'Zak' ? '12 95 400 345' : '330 95 400 345'}
    role="img" aria-label={name}>
    <defs><clipPath id={clip}><path d={contours[name]} /></clipPath></defs>
    <image href="/runnit-legends-hero.webp" width="708" height="440" clipPath={`url(#${clip})`} />
  </svg>;
}
