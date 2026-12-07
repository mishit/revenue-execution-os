'use client';
import { useEffect, useState } from 'react';

const call = async (body?: object) => {
  const response = await fetch('/api/telegram', { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { 'content-type': 'application/json', 'x-private-access-token': localStorage.getItem('private_access_token') || '' }, body: body && JSON.stringify(body) });
  const result = await response.json() as { ok: boolean; error?: string; name?: string | null; sent?: boolean };
  if (!result.ok) throw new Error(result.error);
  return result;
};

const button = 'rounded-lg border border-line px-3 py-2 text-sm font-semibold';

export default function TelegramCard({ onMessage }: { onMessage: (message: string) => void }) {
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { call().then(r => setName(r.name ?? null)).catch(e => setError(e.message)); }, []);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try { await action(); } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong'); }
    setBusy(false);
  };

  return (
    <div className="rounded-2xl border border-line bg-white p-5 shadow-sm max-w-xl">
      <h3 className="font-bold">Telegram reminder</h3>
      <p className="text-sm text-slate-500 mt-2">Around 9 am: who to message today. Around 7 pm: what is still to send for your targets. Both update as you work and disappear when done. On Sunday evening: your week and a backup file.</p>
      {name ? (
        <>
          <p className="text-sm text-moss font-semibold mt-4">Connected to {name}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button disabled={busy} className="rounded-lg bg-moss text-white px-3 py-2 text-sm font-semibold" onClick={() => run(async () => { const r = await call({ action: 'send' }); onMessage(r.sent ? 'Reminder sent to Telegram.' : 'Nothing is due, so no message was sent.'); })}>Send reminder now</button>
            <button disabled={busy} className={button} onClick={() => run(async () => { await call({ action: 'weekly' }); onMessage('Weekly summary and backup sent to Telegram.'); })}>Send weekly summary and backup</button>
            <button disabled={busy} className={button} onClick={() => run(async () => { await call({ action: 'disconnect' }); setName(null); })}>Disconnect</button>
          </div>
        </>
      ) : (
        <form className="mt-4" onSubmit={event => {
          event.preventDefault();
          const token = String(new FormData(event.currentTarget).get('token') || '');
          run(async () => setName((await call({ action: 'connect', token })).name ?? null));
        }}>
          <label className="block text-sm text-slate-600">
            Bot token from BotFather
            <input name="token" type="password" required autoComplete="off" className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-sm" />
          </label>
          <button type="submit" disabled={busy} className="mt-3 rounded-lg bg-moss text-white px-3 py-2 text-sm font-semibold">{busy ? 'Connecting…' : 'Connect'}</button>
        </form>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-coral">{error}</p>}
    </div>
  );
}
