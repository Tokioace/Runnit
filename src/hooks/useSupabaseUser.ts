import { useEffect, useState, useCallback, useRef } from 'react';
import { accountRow } from '../lib/accountRow';
import { accountAuthTransport, supabase } from '../lib/supabaseClient';
import { createAuthSnapshotGuard, shareSessionRead } from '../lib/authSnapshotGuard';
import { watchAuthPageCache } from '../lib/authPageCache';
import { createAuthSessionLifetime } from '../lib/authSessionLifetime';
import { withRequestDeadline } from '../lib/requestDeadline';
import { createAccountMutationGuard, confirmMutationIdentity } from '../lib/accountMutationGuard';
import {
  getAccountDisplayName, getAccountDisplayNameError, normalizeDisplayName,
} from '../lib/accountProfile';
import { authCallbackUrl, emailLoginOptions, isNativeAuthRuntime, type SocialProvider } from '../lib/authRedirect';
import { getWalkingCalibration, type WalkingCalibration } from '../lib/strideCalibration';

// Only vite.street.ts substitutes a local owner read without JWT fields.
const streetPreview = import.meta.env?.MODE === 'street';

export type AuthUser = {
  id: string;
  email?: string;
  displayName: string;
  emailConfirmed: boolean;
  walkingCalibration: WalkingCalibration | null;
  createdAt?: string;
  sessionSignal?: AbortSignal;
};

type SessionUser = NonNullable<Awaited<ReturnType<typeof supabase.auth.getUser>>['data']['user']>;

function toAuthUser(user: SessionUser | null | undefined, sessionSignal?: AbortSignal): AuthUser | null {
  if (!user) return null;
  return {
    id: user.id,
    sessionSignal,
    email: user.email || undefined,
    displayName: getAccountDisplayName(user.user_metadata),
    emailConfirmed: Boolean(user.email_confirmed_at),
    walkingCalibration: getWalkingCalibration(user.user_metadata),
    createdAt: user.created_at,
  };
}

async function readAuthenticatedUserId(): Promise<string | null> {
  const { data, error } = await supabase.auth.getUser();
  return error ? null : data.user?.id ?? null;
}

export function useSupabaseUser() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<boolean | 'logout'>(false);
  const mutationGuard = useRef(createAccountMutationGuard());
  const retry = useRef<() => void>();
  const logoutConflict = useRef<() => void>();
  const retrySession = useCallback(() => retry.current?.(), []);

  useEffect(() => {
    const guard = createAuthSnapshotGuard();
    const sessionLifetime = createAuthSessionLifetime();
    let initialController = new AbortController();
    let readSession = shareSessionRead(() => supabase.auth.getSession());
    let authUpdates = 0;
    let verifyNotifications = false;
    let confirming = false;
    const retire = () => {
      guard.invalidate();
      verifyNotifications = true;
      confirming = false;
      retry.current = undefined;
      initialController.abort();
    };
    const freshRead = () => {
      // Never join an SDK read from before the last login or page boundary.
      initialController = new AbortController();
      readSession = shareSessionRead(() => supabase.auth.getSession());
      void init();
    };
    const cache = typeof window === 'undefined' ? undefined : watchAuthPageCache(retire, () => {
      retire();
      freshRead();
    });
    const commit = cache?.commit ?? (update => update());
    const unavailable = (resume = freshRead, conflict = false) => {
      mutationGuard.current.setAccount(null);
      sessionLifetime.update(null);
      retry.current = () => {
        retry.current = undefined;
        setLoading(true);
        setLoadError(false);
        resume();
      };
      commit(() => {
        setLoadError(conflict ? 'logout' : true);
        setUser(null);
        setLoading(false);
      });
    };
    logoutConflict.current = () => {
      // A different login may already occupy shared browser storage.
      // Retire this screen and require a fresh read without clearing it.
      retire();
      unavailable(freshRead, true);
    };
    const init = async () => {
      const initialRevision = guard.capture();
      try {
        // Bound the caller only: the SDK may continue recovering its session.
        let observed = authUpdates;
        const { data, error } = await withRequestDeadline(async signal => {
          const snapshot = await readSession();
          if (observed === authUpdates || signal.aborted) return snapshot;
          // A refresh may emit an event under the SDK lock. Read again only
          // after it releases that lock, within the original time budget.
          observed = authUpdates;
          return supabase.auth.getSession();
        }, 15000, initialController.signal);
        if (!guard.isCurrent(initialRevision)) return;
        if (observed !== authUpdates) throw Error('Session changed during restoration');
        if (error) throw error;
        if (data.session && !streetPreview && !sessionLifetime.canRestore(data.session)) throw Error('Session unavailable');
        const signal = sessionLifetime.update(data.session);
        commit(() => {
          mutationGuard.current.setAccount(data.session?.user.id ?? null);
          setUser(toAuthUser(data.session?.user, signal));
          setLoadError(false);
        });
      } catch {
        if (!guard.isCurrent(initialRevision)) return;
        // Only a timed-out startup can safely rejoin the same SDK read.
        unavailable(initialRevision ? freshRead : () => void init());
      } finally {
        if (guard.isCurrent(initialRevision)) {
          confirming = false;
          setLoading(false);
        }
      }
    };
    void init();

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      // A late positive notification cannot uncover a suspended profile.
      // Sign-out still wins immediately. Ignore old initial notifications.
      if (session && event !== 'INITIAL_SESSION' && (confirming || cache?.checking())) {
        authUpdates++;
        return;
      }
      // An unusable initial event must not cancel the bounded SDK read.
      const needsRead = session && !streetPreview && !sessionLifetime.canRestore(session);
      if (event === 'INITIAL_SESSION' && needsRead) return;
      if (!guard.acceptEvent(event, Boolean(session))) return;
      retry.current = undefined;
      initialController.abort();
      confirming = false;
      if (!session || needsRead) verifyNotifications = true;
      if (session && !streetPreview && (verifyNotifications || needsRead)) {
        // After logout or a cache boundary another tab may still deliver
        // a positive event for the previous login. Use only a fresh SDK
        // snapshot. Return from the SDK callback before asking for its lock.
        confirming = true;
        const revision = guard.capture();
        queueMicrotask(() => {
          if (!guard.isCurrent(revision)) return;
          freshRead();
        });
        return;
      }
      commit(() => {
        mutationGuard.current.setAccount(session?.user.id ?? null);
        setUser(toAuthUser(session?.user, sessionLifetime.update(session)));
        setLoading(false);
        setLoadError(false);
      });
    });

    return () => {
      retry.current = undefined;
      logoutConflict.current = undefined;
      cache?.close();
      guard.close();
      sessionLifetime.close();
      mutationGuard.current.setAccount(null);
      initialController.abort();
      sub.subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw error;
    return data;
  }, []);

  const signUp = useCallback(async (email: string, password: string, displayName?: string) => {
    const nickname = displayName === undefined ? undefined : normalizeDisplayName(displayName);
    if (nickname !== undefined) {
      const validationError = getAccountDisplayNameError(nickname);
      if (validationError) throw new Error(validationError);
    }
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(), password,
      options: {
        ...(!isNativeAuthRuntime() ? { emailRedirectTo: authCallbackUrl(window.location.origin) } : {}),
        ...(nickname !== undefined ? { data: { display_name: nickname } } : {}),
      },
    });
    if (error) throw error;
    return data;
  }, []);

  const resendSignupConfirmation = useCallback(async (email: string) => {
    const address = email.trim();
    if (!isNativeAuthRuntime() || !address) throw new Error('Invalid confirmation request');
    const { error } = await supabase.auth.resend({ type: 'signup', email: address });
    if (error) throw error;
  }, []);

  const signInWithProvider = useCallback(async (provider: SocialProvider) => {
    if (isNativeAuthRuntime()) throw new Error('Native provider login disabled until secure callback support is available.');
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: authCallbackUrl(window.location.origin) },
    });
    if (error) throw error;
    return data;
  }, []);

  const sendMagicLink = useCallback(async (email: string) => {
    const { data, error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: emailLoginOptions(window.location.href, window.location.origin),
    });
    if (error) throw error;
    return data;
  }, []);

  // Email OTP stays inside the same browser, avoiding cross-browser Magic Link
  // redirects (for example Outlook opening Edge instead of Safari).
  const verifyEmailOtp = useCallback(async (email: string, token: string) => {
    const cleanEmail = email.trim();
    const cleanToken = token.trim();
    if (!/^\d{6}$/.test(cleanToken)) {
      throw new Error('Bitte gib den sechsstelligen Code aus deiner E-Mail ein.');
    }
    const { data, error } = await supabase.auth.verifyOtp({
      email: cleanEmail,
      token: cleanToken,
      type: 'email',
    });
    if (error) throw error;
    return data;
  }, []);

  const beginAccountMutation = useCallback(() => mutationGuard.current.begin(user?.id ?? null, user?.sessionSignal), [user?.id, user?.sessionSignal]);

  const changePassword = useCallback(async (password: string) => {
    if (password.length < 8) throw new Error('Das Passwort muss mindestens 8 Zeichen lang sein.');
    const assertCurrent = beginAccountMutation();
    await confirmMutationIdentity(user?.id ?? null, assertCurrent, readAuthenticatedUserId);
    assertCurrent();
    const { data, error } = await accountAuthTransport.run(user?.id, user?.sessionSignal, assertCurrent,
      () => supabase.auth.updateUser({ password }));
    assertCurrent();
    if (error) throw error;
    if (data.user?.id !== user?.id) throw new Error('Passwortänderung nicht für dieses Konto bestätigt.');
  }, [user?.id, beginAccountMutation]);

  const updateDisplayName = useCallback(async (displayName: string) => {
    const nickname = normalizeDisplayName(displayName);
    const validationError = getAccountDisplayNameError(nickname);
    if (validationError) throw new Error(validationError);
    const assertCurrent = beginAccountMutation();
    await confirmMutationIdentity(user?.id ?? null, assertCurrent, readAuthenticatedUserId);
    assertCurrent();
    const { data, error } = await accountAuthTransport.run(user?.id, user?.sessionSignal, assertCurrent,
      () => supabase.auth.updateUser({ data: { display_name: nickname } }));
    assertCurrent();
    if (error) throw error;
    if (!data.user || data.user.id !== user?.id) throw new Error('Profiländerung nicht für dieses Konto bestätigt.');
    // Keep the public leaderboard and private profile using the same nickname.
    // RLS restricts the write to the authenticated user's own row.
    const synced = await withRequestDeadline(async signal => {
      const update = await accountRow(supabase, data.user.id, user.sessionSignal, signal);
      assertCurrent();
      return update({ username: nickname }).select('id,username').abortSignal(signal).single();
    }, 15000, user.sessionSignal);
    assertCurrent();
    // USER_UPDATED already updates every mounted consumer. Do not restore
    // the older identity here after the asynchronous profile row sync.
    if (synced.error || synced.data?.id !== user.id || synced.data?.username !== nickname) {
      throw new Error('Profilname geändert, aber die Rangliste konnte nicht synchronisiert werden. Bitte erneut speichern.');
    }
    return data;
  }, [user?.id, beginAccountMutation]);

  const signOut = useCallback(async () => {
    const assertCurrent = beginAccountMutation();
    const { error } = await accountAuthTransport.run(user?.id, user?.sessionSignal, assertCurrent,
      () => supabase.auth.signOut({ scope: 'global' }), 'logout');
    if (error?.status === 409 && user?.sessionSignal && !user.sessionSignal.aborted) logoutConflict.current?.();
    if (error) throw error;
    // SIGNED_OUT is the authoritative update; a late operation completion
    // must not clear a newer sign-in.
  }, [user?.id, user?.sessionSignal, beginAccountMutation]);

  return { user, loading, loadError: Boolean(loadError), logoutConflict: loadError === 'logout',
    retrySession, signIn, signUp, resendSignupConfirmation, signInWithProvider, sendMagicLink, verifyEmailOtp, changePassword, updateDisplayName, signOut, beginAccountMutation } as const;
}

export type UseSupabaseUserReturn = ReturnType<typeof useSupabaseUser>;
