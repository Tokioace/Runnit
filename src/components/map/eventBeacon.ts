import './eventBeacon.css';

/** Reuse the finish flag and the existing hit target, label and click handlers.
 * The marker may turn into a group and back many times during a camera move. */
export function addEventBeacon(button: HTMLButtonElement): void {
  if (button.classList.contains('is-demo') || button.classList.contains('event-beacon')) return;
  const flag = button.querySelector('.runnit-gl-marker-glyph');
  if (!flag) return;

  const light = document.createElement('span');
  light.className = 'event-beacon-light';
  light.setAttribute('aria-hidden', 'true');
  const lens = document.createElement('span');
  lens.className = 'event-beacon-lens';
  lens.appendChild(flag);
  light.appendChild(lens);
  button.appendChild(light);
  button.classList.add('event-beacon');
}
