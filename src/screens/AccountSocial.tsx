import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Crown, Dna } from 'lucide-react';
import { Screen } from '../street/social/RankingUI';
import '../styles/accountSocial.css';

const tabs=[
  ['contacts','Kontakte'],['calendar','Termine'],['crew','Crew'],['','Duellbilanz'],
] as const;

export default function AccountSocial({tab,children}:{tab:'contacts'|'calendar'|'crew';children:ReactNode}){
  const crew=tab==='crew';
  return <Screen title={crew?'Crew':'Rivals'} scene={crew?'crew':'rivals'}
    className={'account-social account-'+(crew?'crews':tab)} back="/rivals"
    caption={<>
      <Link to="/dna"><Dna size={19} aria-hidden/>Meine DNA</Link>
      <Link to="/leaderboard"><Crown size={19} aria-hidden/>Ranglisten</Link>
    </>}>
    <nav aria-label="Rivalen" className="soc-tabs aero-glass">
      {tabs.map(([id,label])=><Link key={id} to={id?'/rivals?tab='+id:'/rivals'}
        aria-current={id===tab?'page':undefined}>{label}</Link>)}
    </nav>
    <div className="account-social-body">{children}</div>
  </Screen>;
}
