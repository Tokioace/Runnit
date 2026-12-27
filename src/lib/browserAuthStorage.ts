type AccountStorage = Pick<Storage,'getItem'|'setItem'|'removeItem'>;

// The SDK normally chooses localStorage or an in-memory adapter once at
// startup. Share that choice with the transport. Readability alone is not
// enough: a quota-limited browser can read null while Auth lives in memory.
export function browserAuthStorage(open: () => AccountStorage = () => window.localStorage): AccountStorage {
  try {
    const storage = open();
    const probe = 'runnit:auth-probe:' + Math.random() + '-' + Date.now();
    if (storage.getItem(probe) === null) {
      storage.setItem(probe, '1');
      storage.removeItem(probe);
      return storage;
    }
  } catch { /* No access or no quota. Keep this page's login in memory only. */ }

  const local = new Map<string,string>();
  return {
    getItem: key => local.get(key) ?? null,
    setItem: (key, value) => { local.set(key,value); },
    removeItem: key => { local.delete(key); },
  };
}
