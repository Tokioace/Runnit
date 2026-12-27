import { flushSync } from 'react-dom';

// A replacement Ghost can unmount its player while the session modal
// makes its trigger inert. Keep only the focus intent for that modal.
const pendingFocus = new WeakMap<HTMLDialogElement, {target:HTMLElement; session:AbortSignal}>();
export function focusAfterSessionCheck(target:HTMLElement|null, session:AbortSignal) {
  if (!target || session.aborted) return;
  const modal = document.querySelector<HTMLDialogElement>('dialog.runnit-session-check[open]');
  if (modal) pendingFocus.set(modal,{target,session});
  else target.focus({preventScroll:true});
}

// A restored document can have missed SIGNED_OUT in a different tab.
// Cover the cached frame, including dialogs in the browser's top layer.
// Keep the React tree mounted so a matching login retains its race and forms.
export function watchAuthPageCache(retire: () => void, restore: () => void) {
  const cover = document.createElement('style');
  cover.textContent = `
    #root, body > :not(.runnit-session-check), dialog[open]:not(.runnit-session-check), [popover] {
      opacity:0!important; transition:none!important
    }
    .runnit-session-check::backdrop { background:#03142d }
  `;
  const status = document.createElement('dialog');
  status.className = 'runnit-session-check';
  status.setAttribute('aria-label', 'Anmeldung prüfen');
  status.style.cssText = `
    box-sizing:border-box;max-width:min(90vw,23rem);margin:auto;padding:1.25rem;
    color:#f5fbff;background:linear-gradient(165deg,#124576,#031e3f 75%);
    border:1px solid #54dfff;border-radius:1.25rem;text-align:center;
    box-shadow:inset 0 2px 5px #9cecff55,0 8px 30px #009dff35;
    font:700 1rem/1.5 system-ui,sans-serif;
  `;
  status.textContent = 'Deine Anmeldung wird geprüft …';
  status.addEventListener('cancel', event => event.preventDefault());
  let away = false;
  let focused: HTMLElement | undefined;

  function hide(event: PageTransitionEvent) {
    if (!event.persisted) return;
    away = true;
    if (!cover.isConnected) document.head.append(cover);
    retire();
  }
  function show(event: PageTransitionEvent) {
    if (!event.persisted) return;
    away = false;
    if (!cover.isConnected) document.head.append(cover);
    // A native modal also blocks the previously open dialog and keyboard.
    if (!status.isConnected) document.body.append(status);
    if (!status.open) {
      const element = document.activeElement;
      if (element instanceof HTMLElement && element !== document.body) focused = element;
      status.showModal();
    }
    restore();
  }
  function release() {
    const wasOpen = status.open;
    const pending = pendingFocus.get(status);
    pendingFocus.delete(status);
    if (wasOpen) status.close();
    status.remove();
    cover.remove();
    // Native close normally returns focus. A paused map or replay can
    // replace the old control while keeping its enclosing dialog open.
    if (wasOpen && pending?.target.isConnected && !pending.session.aborted) {
      pending.target.focus({preventScroll:true});
    } else if (wasOpen && document.activeElement === document.body) {
      const target = focused?.isConnected ? focused : document.querySelector<HTMLDialogElement>('#root dialog:modal');
      target?.focus({ preventScroll: true });
    }
    focused = undefined;
  }
  const capture = { capture: true };
  window.addEventListener('pagehide', hide, capture);
  window.addEventListener('pageshow', show, capture);
  return {
    checking: () => status.open && !away,
    commit(update: () => void) {
      if (!cover.isConnected || away) return update();
      // A batched setUser alone could uncover the previous account for
      // one frame. Commit the new owner (or error) before closing the modal.
      flushSync(update);
      if (!away) release();
    },
    close() {
      window.removeEventListener('pagehide', hide, capture);
      window.removeEventListener('pageshow', show, capture);
      release();
    },
  };
}
