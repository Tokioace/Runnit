export type CoachName = 'Zak' | 'Zoe';

// Two independently directed gestures. Preserve the full silhouette and let
// the parent compose the greeting and the interactive tour at different sizes.
export default function Mascot({ name, className, pointing = false, head = false }: {
  name: CoachName;
  className?: string;
  pointing?: boolean;
  head?: boolean;
}) {
  const view = name === 'Zak' ? '110 0 310 280' : '142 0 340 297';
  return <svg className={className} viewBox={head ? view : '0 0 520 693'} role="img" aria-label={name}>
    <image width="520" height="693" href={'/street/'+name.toLowerCase()+(pointing?'-point.webp':'-welcome.webp')} />
  </svg>;
}
