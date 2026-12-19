export type CoachName = 'Zak' | 'Zoe';

// Two independently directed gestures. Preserve the full silhouette and let
// the parent compose the greeting and the interactive tour at different sizes.
export default function Mascot({ name, className, pointing = false }: {
  name: CoachName;
  className?: string;
  pointing?: boolean;
}) {
  return <svg className={className} viewBox="0 0 520 693" role="img" aria-label={name}>
    <image width="520" height="693" href={'/street/'+name.toLowerCase()+(pointing?'-point.webp':'-welcome.webp')} />
  </svg>;
}
