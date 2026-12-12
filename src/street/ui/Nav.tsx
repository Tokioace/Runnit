import { FlagTriangleRight, House, Trophy, UserRound, UsersRound } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';

const tabs = [
  { href: '/', label: 'Home', icon: House, also: ['/home', '/dashboard'] },
  { href: '/races', label: 'Rennen', icon: FlagTriangleRight, also: ['/routes', '/map', '/ghost-run'] },
  { href: '/leaderboard', label: 'Rangliste', icon: Trophy, also: [] },
  { href: '/rivals', label: 'Rivalen', icon: UsersRound, also: ['/community-profile'] },
  { href: '/profile', label: 'Profil', icon: UserRound, also: ['/runner', '/stats', '/coach'] },
];

export default function Nav() {
  const { pathname } = useLocation();
  const base = '/' + pathname.split('/')[1];
  return (
    <nav className="aero-dock" aria-label="Hauptnavigation">
      {tabs.map(({ href, label, icon: Icon, also }) => {
        const active = href === base || also.includes(base);
        return (
          <Link key={href} to={href} aria-current={active ? 'page' : undefined}>
            <Icon size={22} strokeWidth={active ? 2.6 : 2} aria-hidden />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
