import { Navigate } from 'react-router-dom';
import type { UseSupabaseUserReturn } from '../hooks/useSupabaseUser';
import { supabase } from '../lib/supabaseClient';
import { outfitTransport, transferOutfit } from '../lib/accountOutfit';
import Creator, { type OutfitBackup } from '../street/motion/Creator';

export default function AccountCreator({ auth }: { auth: UseSupabaseUserReturn }) {
  const { user, beginAccountMutation } = auth;
  if (!user) return <Navigate to="/home" replace/>;
  const session = user.sessionSignal;
  const service: OutfitBackup | undefined = session && !session.aborted ? {
    target: 'Konto',
    description: 'Ein neuer Look ersetzt die bisherige Sicherung im Konto. Deine lokalen Looks bleiben erhalten.',
    transfer: (action, look, signal) => transferOutfit(
      outfitTransport(supabase.auth, import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY), {
      userId: user.id, session, beginAccountMutation, signal,
    }, action, look),
  } : undefined;
  return <Creator userId={user.id} service={service}/>;
}
