import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createMeasurementLifetime } from '../../lib/measurementLifetime';
import { readAccountDeletionRequest, requestAccountDeletion } from '../../db/accountDeletionRequest';
import { isDeletionConfirmation, type DeletionRequest } from '../../lib/accountDeletionRequest';

export default function AccountDeletionPanel({ userId, session }: { userId: string; session: AbortSignal }) {
  const [request, setRequest] = useState<DeletionRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [revision, setRevision] = useState(0);
  const pendingRef = useRef(false);
  const requestController = useRef<AbortController | null>(null);
  const [lifetime] = useState(() => createMeasurementLifetime());
  useEffect(() => {
    if (session.aborted) return;
    lifetime.open();
    const controller = new AbortController();
    requestController.current = controller;
    const current = lifetime.capture();
    setLoading(true); setLoadFailed(false);
    const retire = () => {
      lifetime.close();
      controller.abort();
      if (requestController.current === controller) requestController.current = null;
    };
    const onLogout = () => {
      retire();
      setConfirmation(''); setOpen(false); setRequest(null);
    };
    session.addEventListener('abort', onLogout);
    void readAccountDeletionRequest(userId, session, controller.signal).then(value => {
      if (current()) setRequest(value);
    }).catch(() => { if (current()) setLoadFailed(true); })
      .finally(() => { if (current()) setLoading(false); });
    return () => { session.removeEventListener('abort', onLogout); retire(); };
  }, [userId, session, revision, lifetime]);
  if (session.aborted) return null;
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pendingRef.current || !isDeletionConfirmation(confirmation)) return;
    const current = lifetime.capture();
    const controller = requestController.current;
    if (session.aborted || !current() || !controller || controller.signal.aborted) return;
    pendingRef.current = true;
    setBusy(true);
    try {
      const value = await requestAccountDeletion(userId, confirmation, session, controller.signal);
      if (current()) setRequest(value);
    } catch {
      if (current()) { setUnconfirmed(true); setLoadFailed(true); }
    } finally {
      pendingRef.current = false;
      if (current()) { setBusy(false); setOpen(false); setConfirmation(''); }
    }
  };
  return <div className="mt-5 border-t border-white/10 pt-5">
    <h3 className="text-sm font-bold text-white">Konto löschen</h3>
    {loading ? <p role="status" className="mt-2 text-xs text-white/60">Löschstatus wird geladen …</p> :
      loadFailed ? <div className="mt-2 space-y-2">
        <p role="alert" className="text-xs text-rose-200">{unconfirmed
          ? 'Der Eingang deiner Löschanfrage ist unklar. Prüfe den Status, ohne die Anfrage erneut zu senden.'
          : 'Löschstatus konnte nicht geladen werden.'}</p>
        <button type="button" onClick={() => setRevision(n => n+1)} className="min-h-12 w-full rounded-xl border border-white/15 text-sm font-bold">Status prüfen</button>
      </div> :
      request ? <p role="status" className="mt-2 text-xs leading-5 text-amber-100">
        Löschanfrage erhalten am {new Date(request.requested_at).toLocaleDateString('de-DE')}. Dein Konto ist noch nicht gelöscht. Du erhältst nach Abschluss eine Bestätigung per E-Mail.
      </p> :
      open ? <form onSubmit={event => { void submit(event); }} className="mt-3 space-y-3">
        <p className="text-xs leading-5 text-white/75">Beantrage die dauerhafte Löschung deines Kontos und der zugehörigen personenbezogenen Daten, soweit keine gesetzliche Aufbewahrungspflicht besteht. Die Bearbeitung erfolgt manuell; das Konto wird nicht sofort gelöscht.</p>
        <label htmlFor="confirm-account-deletion" className="block text-xs font-semibold">Zur Bestätigung LÖSCHEN eingeben</label>
        <input id="confirm-account-deletion" value={confirmation} onChange={event => setConfirmation(event.target.value)}
          autoComplete="off" disabled={busy} className="min-h-12 w-full rounded-xl border border-rose-300/25 bg-[#101322] px-4 text-base" />
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={busy} onClick={() => { setOpen(false); setConfirmation(''); }} className="min-h-12 rounded-xl border border-white/15 text-sm font-bold">Abbrechen</button>
          <button type="submit" disabled={busy || !isDeletionConfirmation(confirmation)} className="min-h-12 rounded-xl border border-rose-300/30 bg-rose-500/20 text-sm font-bold text-rose-100 disabled:opacity-50">{busy ? 'Senden …' : 'Löschung beantragen'}</button>
        </div>
      </form> : <>
        {unconfirmed && <p role="status" className="mt-2 text-xs text-white/75">Aktuell ist keine Löschanfrage für dein Konto hinterlegt.</p>}
        <button type="button" onClick={() => setOpen(true)} className="mt-3 min-h-12 w-full rounded-xl border border-rose-300/25 bg-rose-500/10 text-sm font-bold text-rose-200">Konto dauerhaft löschen</button>
      </>}
  </div>;
}
