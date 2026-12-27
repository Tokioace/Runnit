import { ChevronsRight } from 'lucide-react';
import Runner from '../../street/motion/Runner';

// The lane owns distance and timing. A synthetic rival has no profile.
export default function AnimatedRunner({ moving, rival, userId }: {
  moving: boolean;
  rival?: boolean;
  userId?: string;
}) {
  return (
    <span aria-hidden="true" className="relative grid h-full w-full place-items-center overflow-hidden rounded-full">
      {rival
        ? <ChevronsRight size={25} strokeWidth={3} className="text-fuchsia-50" />
        : <Runner userId={userId} portrait className="block h-full w-full" />}
      {moving && <span className="absolute inset-0 rounded-full border-2 border-white motion-safe:animate-pulse" />}
    </span>
  );
}
