'use client';
import { useState } from 'react';

export default function LockScreen({ onUnlock }: { onUnlock: (password: string) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  return (
    <main className="min-h-screen grid place-items-center p-6">
      <form className="w-full max-w-sm rounded-2xl border border-line bg-white p-6 shadow-sm" onSubmit={async event => {
        event.preventDefault();
        const password = String(new FormData(event.currentTarget).get('password') || '').trim();
        setBusy(true);
        await onUnlock(password);
        // Still on this screen means the password was refused.
        setTried(true);
        setBusy(false);
      }}>
        <h1 className="text-lg font-bold">Revenue Execution OS</h1>
        <label className="mt-4 block text-sm text-slate-600">
          Password
          <input name="password" type="password" required autoFocus autoComplete="current-password" className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-sm" />
        </label>
        {tried && !busy && <p role="alert" className="mt-3 text-sm text-coral">That password did not work.</p>}
        <button type="submit" disabled={busy} className="mt-5 w-full rounded-lg bg-moss text-white px-3 py-2 text-sm font-semibold">{busy ? 'Checking…' : 'Open'}</button>
      </form>
    </main>
  );
}
