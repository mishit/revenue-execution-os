'use client';
import { useEffect, useRef, useState } from 'react';
import { fromItems, toItems, type Item, type Items, type Workspace } from './items';

const TOKEN = 'private_access_token';
// Where the earlier version kept everything; read once and then removed.
const OLD_DATA = 'revenue_os_added';
const OLD_META = 'revenue_os_sync';
const BATCH = 500;

/** local: no database. setup: database table missing. offline: changes wait in this browser. */
export type SyncMode = 'checking' | 'local' | 'locked' | 'setup' | 'saving' | 'synced' | 'offline';

/** items: this browser's copy. pending: not yet saved online (null means deleted). cursor: read up to here. */
type Saved = { items: Items; pending: Record<string, Item | null>; cursor: string | null };

// IndexedDB holds far more than localStorage.
function database<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('revenue_os', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const transaction = open.result.transaction('kv', mode);
      const request = run(transaction.objectStore('kv'));
      transaction.oncomplete = () => { open.result.close(); resolve(request.result as T); };
      transaction.onerror = transaction.onabort = () => { open.result.close(); reject(transaction.error); };
    };
  });
}

export function useStore<T extends Workspace>(empty: T) {
  const [data, setData] = useState<T>(empty);
  const [mode, setMode] = useState<SyncMode>('checking');
  const saved = useRef<Saved>({ items: {}, pending: {}, cursor: null });
  const running = useRef<Promise<void> | null>(null);

  const show = () => setData(fromItems(saved.current.items, empty));
  const persist = () => database('readwrite', store => store.put(saved.current, 'state')).catch(() => setMode('offline'));

  const call = (query = '', init?: RequestInit) => fetch(`/api/state${query}`, { ...init, cache: 'no-store', headers: { 'content-type': 'application/json', 'x-private-access-token': localStorage.getItem(TOKEN) || '' } });

  /** Reads what changed online, then sends what changed here. */
  const run = async () => {
    let offset = 0;
    let cursor: string | null = null;
    let changed = false;
    for (let more = true; more;) {
      const response = await call(`?offset=${offset}${saved.current.cursor ? `&since=${encodeURIComponent(saved.current.cursor)}` : ''}`);
      if (response.status === 401) return setMode('locked');
      const body = await response.json();
      if (body.configured === false) return setMode('local');
      if (body.setup) return setMode('setup');
      if (!response.ok) return setMode('offline');
      for (const [key, value] of body.items as [string, Item | null][]) {
        // A change still waiting to be sent from here wins.
        if (key in saved.current.pending || JSON.stringify(saved.current.items[key] ?? null) === JSON.stringify(value)) continue;
        if (value) saved.current.items[key] = value;
        else delete saved.current.items[key];
        changed = true;
      }
      offset += body.items.length;
      cursor ??= body.cursor;
      more = body.more;
    }
    saved.current.cursor = cursor;
    if (changed) show();

    for (let batch = Object.entries(saved.current.pending).slice(0, BATCH); batch.length; batch = Object.entries(saved.current.pending).slice(0, BATCH)) {
      setMode('saving');
      const response = await call('', { method: 'PUT', body: JSON.stringify({ changes: batch }) });
      if (response.status === 401) return setMode('locked');
      if (!response.ok) return setMode('offline');
      // Anything changed again while sending stays pending.
      for (const [key, value] of batch) if (saved.current.pending[key] === value) delete saved.current.pending[key];
    }
    await persist();
    setMode('synced');
  };

  const sync = (): Promise<void> => running.current ??= run().catch(() => setMode('offline')).finally(() => {
    running.current = null;
  });

  const load = async () => {
    try {
      const stored = await database<Saved | undefined>('readonly', store => store.get('state'));
      if (stored) saved.current = stored;
      else {
        const old = localStorage.getItem(OLD_DATA);
        const meta = JSON.parse(localStorage.getItem(OLD_META) || 'null') as { dirty?: boolean } | null;
        // Only entries that never reached the database need carrying over.
        if (old && (!meta || meta.dirty)) {
          const items = toItems(JSON.parse(old));
          saved.current = { items, pending: { ...items }, cursor: null };
        }
        await database('readwrite', store => store.put(saved.current, 'state'));
      }
      localStorage.removeItem(OLD_DATA);
      localStorage.removeItem(OLD_META);
    } catch { /* unreadable browser storage: start from the database */ }
    show();
    // Show this browser's copy straight away while checking for newer changes.
    if (saved.current.cursor && localStorage.getItem(TOKEN)) setMode('synced');
    await sync();
  };

  useEffect(() => {
    load();
    const again = () => { sync(); };
    window.addEventListener('focus', again);
    window.addEventListener('online', again);
    const timer = setInterval(() => { if (Object.keys(saved.current.pending).length) sync(); }, 30000);
    return () => {
      window.removeEventListener('focus', again);
      window.removeEventListener('online', again);
      clearInterval(timer);
    };
  }, []);

  const store = (next: T) => {
    // Compare with what was on screen, so entries still arriving are not mistaken for deletions.
    const before = toItems(data);
    const after = toItems(next);
    for (const [key, value] of Object.entries(after)) {
      if (before[key] !== value && JSON.stringify(before[key]) !== JSON.stringify(value)) saved.current.items[key] = saved.current.pending[key] = value;
    }
    for (const key of Object.keys(before)) if (!(key in after)) {
      delete saved.current.items[key];
      saved.current.pending[key] = null;
    }
    show();
    persist();
    // A save already under way may have passed this change by, so check again after it.
    sync().then(() => { if (Object.keys(saved.current.pending).length) setTimeout(sync, 1000); });
    return true;
  };

  /** Trades the password for a session. Returns what went wrong, or nothing. */
  const unlock = async (password: string) => {
    try {
      const response = await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }) });
      const body = await response.json() as { session?: string; error?: string };
      if (!body.session) return body.error || 'Could not sign in.';
      localStorage.setItem(TOKEN, body.session);
    } catch { return 'No connection. Try again.'; }
    await running.current;
    await sync();
    return '';
  };

  const lock = () => {
    localStorage.removeItem(TOKEN);
    setMode('locked');
  };

  return { data, store, mode, unlock, lock, refresh: sync };
}
