import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, LogOut, Mail, Pencil, Save, ShieldAlert } from 'lucide-react';
import Runner from '../../street/motion/Runner';
import type { AuthUser, UseSupabaseUserReturn } from '../../hooks/useSupabaseUser';
import { getAccountDisplayNameError } from '../../lib/accountProfile';
import AccountDeletionPanel from './AccountDeletionPanel';
import RankingRegionPanel from './RankingRegionPanel';
import { createMeasurementLifetime } from '../../lib/measurementLifetime';
import { raceSessionKey } from '../../lib/authSessionLifetime';

type Props = {
  user: AuthUser;
  updateDisplayName: UseSupabaseUserReturn['updateDisplayName'];
  changePassword: UseSupabaseUserReturn['changePassword'];
  signOut: UseSupabaseUserReturn['signOut'];
};

export default function AccountDetailsPanel({ user, updateDisplayName, changePassword, signOut }: Props) {
  const [passwordEditing, setPasswordEditing] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordPending, setPasswordPending] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const lifetime = useRef(createMeasurementLifetime());
  const submitting = useRef(false);
  useLayoutEffect(() => {
    lifetime.current.open();
    submitting.current = false;
    return () => lifetime.current.close();
  }, [user.id]);

  const beginAction = () => {
    if (!lifetime.current.isActive() || submitting.current) return null;
    submitting.current = true;
    return lifetime.current.capture();
  };

  const savePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (passwordPending || submitting.current || !lifetime.current.isActive()) return;
    setPasswordError(null);
    setPasswordMessage(null);
    if (newPassword.length < 8) {
      setPasswordError('Das Passwort muss mindestens 8 Zeichen lang sein.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Die Passwörter stimmen nicht überein.');
      return;
    }
    const isLive = beginAction();
    if (!isLive) return;
    setPasswordPending(true);
    try {
      await changePassword(newPassword);
      if (!isLive()) return;
      setNewPassword('');
      setConfirmPassword('');
      setPasswordEditing(false);
      setPasswordMessage('Dein Passwort wurde erfolgreich geändert.');
    } catch {
      if (isLive()) setPasswordError('Passwort konnte nicht geändert werden. Prüfe deine Sitzung und versuche es erneut.');
    } finally {
      if (isLive()) {
        submitting.current = false;
        setPasswordPending(false);
      }
    }
  };
  const [draftName, setDraftName] = useState(user.displayName);
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!editing) setDraftName(user.displayName);
  }, [editing, user.displayName]);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending || submitting.current || !lifetime.current.isActive()) return;
    const validation = getAccountDisplayNameError(draftName);
    if (validation) {
      setError(validation);
      return;
    }
    const isLive = beginAction();
    if (!isLive) return;
    setPending(true);
    setError(null);
    setMessage(null);
    try {
      await updateDisplayName(draftName);
      if (!isLive()) return;
      setEditing(false);
      setMessage('Dein Anzeigename wurde gespeichert.');
    } catch {
      if (isLive()) setError('Speichern nicht möglich. Bitte versuche es erneut.');
    } finally {
      if (isLive()) {
        submitting.current = false;
        setPending(false);
      }
    }
  };

  const logout = async () => {
    if (pending || !confirmLogout) return;
    const isLive = beginAction();
    if (!isLive) return;
    setPending(true);
    setError(null);
    try {
      await signOut();
    } catch {
      if (isLive()) {
        setError('Abmelden fehlgeschlagen. Bitte versuche es erneut.');
        submitting.current = false;
        setPending(false);
      }
    }
  };

  const busy = pending || passwordPending;
  return (
    <section aria-label="Dein Runnit-Konto" className="overflow-hidden rounded-[28px] border border-violet-300/20 bg-gradient-to-br from-violet-500/20 via-[#171529] to-cyan-500/[0.075] p-5 shadow-[0_15px_50px_rgba(0,0,0,.18)]">
      <div className="rp-login-card">
        <div className="rp-login-portrait" aria-hidden="true">
          <Runner userId={user.id} portrait />
        </div>
        <div className="min-w-0">
          <p>Angemeldet als</p>
          <h2>{user.displayName || 'Runner'}</h2>
          <small>Anzeigename · nicht identitätsgeprüft</small>
        </div>
      </div>

      <div className="rp-login-email">
        <Mail size={18} aria-hidden="true" />
        <div className="min-w-0">
          <p>E-Mail · nur für dich</p>
          <strong>{user.email || 'Keine E-Mail-Adresse verfügbar'}</strong>
          {user.email && (user.emailConfirmed
            ? <small><CheckCircle2 size={16} aria-hidden="true" />E-Mail-Adresse bestätigt</small>
            : <small data-unconfirmed><ShieldAlert size={16} aria-hidden="true" />E-Mail-Adresse noch nicht bestätigt</small>)}
        </div>
      </div>

      {editing ? (
        <form onSubmit={(event) => { void save(event); }} className="mt-5 space-y-3">
          <label htmlFor="edit-display-name" className="block text-xs font-semibold text-white/75">Neuer Anzeigename</label>
          <input id="edit-display-name" type="text" required minLength={3} maxLength={24} autoComplete="nickname"
            value={draftName} disabled={busy} onChange={event => setDraftName(event.target.value)}
            className="min-h-12 w-full rounded-xl border border-white/20 bg-[#101322] px-4 py-3 text-base text-white outline-none focus:ring-2 focus:ring-violet-400" />
          <p className="text-[11px] leading-5 text-white/50">3–24 Zeichen. Der Name ist nicht eindeutig und keine verifizierte Identität.</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => { setEditing(false); setDraftName(user.displayName); setError(null); }}
              className="min-h-12 rounded-xl border border-white/15 bg-white/5 px-3 text-sm font-bold text-white/75">Abbrechen</button>
            <button type="submit" disabled={busy} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 to-indigo-600 px-3 text-sm font-bold">
              <Save className="h-4 w-4" aria-hidden="true" />{pending ? 'Speichern …' : 'Speichern'}
            </button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => { setEditing(true); setMessage(null); }} disabled={busy}
          className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-violet-300/25 bg-violet-500/15 px-4 text-sm font-bold text-violet-100 transition hover:bg-violet-500/25">
          <Pencil className="h-4 w-4" aria-hidden="true" /> Anzeigenamen bearbeiten
        </button>
      )}

      <div className="mt-5 border-t border-white/10 pt-5">
        {passwordEditing ? (
          <form onSubmit={(event) => { void savePassword(event); }} className="space-y-3">
            <h3 className="text-sm font-bold text-white">Passwort ändern</h3>
            <label htmlFor="new-account-password" className="block text-xs font-semibold text-white/75">Neues Passwort</label>
            <input id="new-account-password" type="password" autoComplete="new-password" required minLength={8}
              value={newPassword} disabled={busy} onChange={event => setNewPassword(event.target.value)}
              className="min-h-12 w-full rounded-xl border border-white/20 bg-[#101322] px-4 py-3 text-base text-white" />
            <label htmlFor="confirm-account-password" className="block text-xs font-semibold text-white/75">Passwort wiederholen</label>
            <input id="confirm-account-password" type="password" autoComplete="new-password" required minLength={8}
              value={confirmPassword} disabled={busy} onChange={event => setConfirmPassword(event.target.value)}
              className="min-h-12 w-full rounded-xl border border-white/20 bg-[#101322] px-4 py-3 text-base text-white" />
            <div className="grid grid-cols-2 gap-2">
              <button type="button" disabled={busy} onClick={() => { setPasswordEditing(false); setNewPassword(''); setConfirmPassword(''); setPasswordError(null); }}
                className="min-h-12 rounded-xl border border-white/15 bg-white/5 px-3 text-sm font-bold">Abbrechen</button>
              <button type="submit" disabled={busy} className="min-h-12 rounded-xl bg-violet-600 px-3 text-sm font-bold">
                {passwordPending ? 'Speichern …' : 'Passwort speichern'}
              </button>
            </div>
          </form>
        ) : (
          <button type="button" disabled={busy} onClick={() => { setPasswordEditing(true); setPasswordMessage(null); }}
            className="min-h-12 w-full rounded-xl border border-violet-300/25 bg-violet-500/15 px-4 text-sm font-bold text-violet-100">
            Passwort ändern
          </button>
        )}
        {passwordError && <p role="alert" className="mt-3 text-xs text-rose-200">{passwordError}</p>}
        {passwordMessage && <p role="status" className="mt-3 text-xs text-emerald-200">{passwordMessage}</p>}
      </div>

      {message && <p role="status" className="mt-4 rounded-xl border border-emerald-300/25 bg-emerald-300/10 p-3 text-xs text-emerald-200">{message}</p>}
      {error && <p role="alert" className="mt-4 rounded-xl border border-rose-300/25 bg-rose-300/10 p-3 text-xs text-rose-200">{error}</p>}
      {confirmLogout ? (
        <div className="mt-6 rounded-2xl border border-amber-300/25 bg-amber-300/[0.07] p-4">
          <p className="text-xs leading-5 text-amber-100">Überall abmelden? Du musst dich auf allen Geräten neu anmelden. Streckenentwürfe, Zeiten und Ghosts, die nur für diese Sitzung gelten, gehen verloren.</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => setConfirmLogout(false)}
              className="min-h-12 rounded-xl border border-white/20 bg-white/10 px-3 text-sm font-bold text-white">Angemeldet bleiben</button>
            <button type="button" disabled={busy} onClick={() => { void logout(); }}
              className="min-h-12 rounded-xl border border-amber-300/30 bg-amber-300/15 px-3 text-sm font-bold text-amber-100">
              {pending ? 'Abmelden …' : 'Wirklich abmelden'}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" disabled={busy} onClick={() => setConfirmLogout(true)}
          className="mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 text-sm font-bold text-white/70 transition hover:bg-white/[0.08]">
          <LogOut className="h-4 w-4" aria-hidden="true" /> Abmelden
        </button>
      )}
      {import.meta.env.VITE_BETA_REGIONS_ENABLED === 'true' && <RankingRegionPanel key={user.id} userId={user.id} />}
      {import.meta.env.VITE_ACCOUNT_DELETION_REQUESTS_ENABLED === 'true' && user.sessionSignal &&
        <AccountDeletionPanel key={raceSessionKey(user)} userId={user.id} session={user.sessionSignal} />}
    </section>
  );
}
