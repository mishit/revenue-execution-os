'use client';
import { useEffect, useRef, useState } from 'react';

const DATA = 'revenue_os_added';
const META = 'revenue_os_sync';
const TOKEN = 'private_access_token';

type Data = {
  prospects: { id: number }[];
  campaigns: { name: string }[];
  money: { id: number }[];
  edits: Record<string, object>;
  hidden: number[];
  templates: Record<string, string>;
};

/** local: no database. setup: database table missing. offline: changes wait in this browser. */
export type SyncMode = 'checking' | 'local' | 'locked' | 'setup' | 'saving' | 'synced' | 'offline';

/** Combines two copies when both changed. Deleted ids stay deleted; this browser wins on the same field. */
function merge<T extends Data>(remote: T, local: T): T {
  const hidden = [...new Set([...remote.hidden, ...local.hidden])];
  const union = <I,>(mine: I[], theirs: I[], key: (item: I) => unknown) => [...mine, ...theirs.filter(t => !mine.some(m => key(m) === key(t)))];
  const edits: Record<string, object> = { ...remote.edits };
  for (const [id, change] of Object.entries(local.edits)) edits[id] = { ...edits[id], ...change };
  return {
    ...remote,
    ...local,
    prospects: union(local.prospects, remote.prospects, p => p.id).filter(p => !hidden.includes(p.id)),
    money: union(local.money, remote.money, m => m.id).filter(m => !hidden.includes(m.id)),
    campaigns: union(remote.campaigns, local.campaigns, c => c.name),
    edits,
    hidden,
    templates: { ...remote.templates, ...local.templates },
  };
}

export function useStore<T extends Data>(empty: T) {
  const [data, setData] = useState<T>(empty);
  const [mode, setMode] = useState<SyncMode>('checking');
  const current = useRef<T>(empty);
  const meta = useRef({ version: 0, dirty: false });
  const changes = useRef(0);
  const running = useRef<Promise<void> | null>(null);

  const persist = () => {
    try {
      localStorage.setItem(DATA, JSON.stringify(current.current));
      localStorage.setItem(META, JSON.stringify(meta.current));
      return true;
    } catch { return false; }
  };

  const apply = (next: T) => {
    current.current = next;
    setData(next);
    return persist();
  };

  const call = (init?: RequestInit) => fetch('/api/state', { ...init, cache: 'no-store', headers: { 'content-type': 'application/json', 'x-private-access-token': localStorage.getItem(TOKEN) || '' } });

  const run = async () => {
    for (let attempt = 0; attempt < 4; attempt++) {
      const response = await call();
      if (response.status === 401) return setMode('locked');
      const body = await response.json();
      if (body.configured === false) return setMode('local');
      if (body.setup) return setMode('setup');
      if (!response.ok) break;
      const remote: T | null = body.data ? { ...empty, ...body.data } : null;
      if (meta.current.dirty) {
        if (remote && body.version !== meta.current.version) apply(merge(remote, current.current));
        const sent = changes.current;
        setMode('saving');
        const saved = await call({ method: 'PUT', body: JSON.stringify({ data: current.current, version: body.version }) });
        if (saved.status === 409) continue;
        if (!saved.ok) break;
        meta.current = { version: body.version + 1, dirty: changes.current !== sent };
        persist();
        if (meta.current.dirty) continue;
      } else if (remote) {
        meta.current = { version: body.version, dirty: false };
        apply(remote);
      }
      return setMode('synced');
    }
    setMode('offline');
  };

  const sync = () => running.current ??= run().catch(() => setMode('offline')).finally(() => { running.current = null; });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(DATA);
      const state = localStorage.getItem(META);
      // Read the sync marker before apply() rewrites it. Entries that were never synced still need uploading.
      meta.current = state ? JSON.parse(state) : { version: 0, dirty: !!saved };
      if (saved) apply({ ...empty, ...JSON.parse(saved) });
    } catch { /* unreadable browser data: start from the server */ }
    sync();
    const again = () => sync();
    window.addEventListener('focus', again);
    window.addEventListener('online', again);
    const timer = setInterval(() => { if (meta.current.dirty) sync(); }, 30000);
    return () => {
      window.removeEventListener('focus', again);
      window.removeEventListener('online', again);
      clearInterval(timer);
    };
  }, []);

  const store = (next: T) => {
    changes.current += 1;
    meta.current = { ...meta.current, dirty: true };
    const ok = apply(next);
    sync();
    return ok;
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

  return { data, store, mode, unlock, lock };
}
