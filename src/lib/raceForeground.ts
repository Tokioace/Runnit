// One set of holds per WebView. A lazy route can mount between the native
// pause and resume, while WebKit still reports a visible document.
const contexts = new WeakMap<Document, ReturnType<typeof observe>>();

function observe(doc: Document, win: Window) {
  let paused = false;
  let away = false;
  const listeners = new Set<() => void>();
  const visible = () => !paused && !away && doc.visibilityState === 'visible';
  const notify = () => {
    for (const listener of [...listeners]) {
      if (listeners.has(listener)) listener();
    }
  };
  const scene = (event: Event) => {
    if (event.target !== doc) return; // A media element can also pause.
    // A resume without a preceding pause still breaks GPS continuity.
    if (!paused) {
      paused = true;
      notify();
    }
    if (event.type === 'resume') {
      paused = false;
      notify();
    }
  };
  doc.addEventListener('pause', scene);
  doc.addEventListener('resume', scene);
  doc.addEventListener('visibilitychange', notify);
  win.addEventListener('pagehide', () => { away = true; notify(); });
  win.addEventListener('pageshow', () => { away = false; notify(); });
  return {visible, subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }};
}

export function raceForeground(doc: Document = document, win: Window = window) {
  let context = contexts.get(doc);
  if (!context) {
    context = observe(doc, win);
    contexts.set(doc, context);
  }
  return context;
}
