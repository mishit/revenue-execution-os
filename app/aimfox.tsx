'use client';
import { useEffect, useState } from 'react';
import type { Report } from '@/lib/aimfox';

type Result = { ok: boolean; error?: string; connected?: boolean; report?: Report | null };

const call = async (body?: object) => {
  const response = await fetch('/api/aimfox', { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { 'content-type': 'application/json', 'x-private-access-token': localStorage.getItem('private_access_token') || '' }, body: body && JSON.stringify(body) });
  const result = await response.json() as Result;
  if (!result.ok) throw new Error(result.error);
  return result;
};

const card = 'rounded-2xl border border-line bg-white p-5 shadow-sm';
const button = 'rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold';
const share = (part: number, whole: number) => whole ? ` (${Math.round(part / whole * 100)}%)` : '';

/** What Aimfox's automated campaigns are doing. Kept apart from the manual lists, so their counts stay yours. */
export default function Aimfox() {
  const [state, setState] = useState<Result | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  const run = async (action?: object) => {
    setBusy(true);
    setError('');
    try {
      if (action) await call(action);
      setState(await call());
    } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong'); }
    setBusy(false);
  };
  useEffect(() => { run(); }, []);

  const data = state?.report;
  const problem = error && <p role="alert" className="mb-4 text-sm text-coral">{error}</p>;
  if (!data) return (
    <>
      {problem}
      {busy ? <div className={`${card} text-sm text-slate-500`}>Loading…</div> : (
        <form className={`${card} max-w-xl`} onSubmit={event => {
          event.preventDefault();
          run({ action: 'connect', key: String(new FormData(event.currentTarget).get('key') || '') });
        }}>
          <h3 className="font-bold">Connect Aimfox</h3>
          <ol className="mt-2 list-decimal pl-5 text-sm text-slate-600 space-y-1">
            <li>In Aimfox, open the workspace that holds your campaigns.</li>
            <li>Go to Workspace Settings, then API keys.</li>
            <li>Create a key with <b>Read-only</b> permission and copy it.</li>
          </ol>
          <label className="mt-4 block text-sm text-slate-600">Aimfox API key
            <input name="key" type="password" required autoComplete="off" className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-sm" />
          </label>
          <button type="submit" className="mt-3 rounded-lg bg-moss text-white px-3 py-2 text-sm font-semibold">Connect</button>
          {state?.connected && <button type="button" className={`${button} ml-2`} onClick={() => run({ action: 'disconnect' })}>Remove saved key</button>}
        </form>
      )}
    </>
  );

  const t = data.totals;
  const replies = data.leads.filter(l => l.replied).length;
  return (
    <>
      {problem}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="text-sm text-slate-500">Account: {data.accounts.join(', ') || 'none'} · numbers below are for the last {data.days} days</div>
        <div className="flex gap-2">
          <button disabled={busy} className={button} onClick={() => run()}>{busy ? 'Loading…' : 'Refresh'}</button>
          <button disabled={busy} className={button} onClick={() => { if (window.confirm('Remove the Aimfox key from this app?')) run({ action: 'disconnect' }); }}>Disconnect</button>
        </div>
      </div>
      <div className="grid grid-cols-4 gap-4 mb-4">
        {([['Connection requests', t.sent_connections, ''], ['Accepted', t.accepted_connections, share(t.accepted_connections, t.sent_connections)], ['Messages and InMails', t.sent_messages + t.sent_inmails, ''], ['Replies', t.replies + t.inmail_replies, '']] as const).map(([label, value, note]) => (
          <div key={label} className={card}><div className="text-sm text-slate-500">{label}</div><div className="text-3xl font-bold mt-2">{value}<span className="text-sm text-slate-500">{note}</span></div></div>
        ))}
      </div>

      <div className={`${card} p-0 overflow-x-auto mb-4`}>
        <div className="px-5 py-4 border-b border-line font-semibold">Campaigns ({data.campaigns.length}) · since each one began</div>
        <table className="w-full text-left text-sm">
          <thead className="text-[11px] uppercase tracking-wide text-slate-500"><tr>{['Campaign', 'State', 'People', 'Requests', 'Accepted', 'Messages', 'InMails', 'Replies'].map(h => <th key={h} className="px-5 py-3 font-semibold">{h}</th>)}</tr></thead>
          <tbody>
            {data.campaigns.map(c => {
              const m = c.metrics;
              return (
                <tr key={c.id} className="border-t border-line">
                  <td className="px-5 py-3 font-semibold">{c.name}</td>
                  <td className="px-5 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${c.state === 'Running' ? 'bg-[#edf5ef] text-moss' : 'bg-slate-100 text-slate-600'}`}>{c.state}</span></td>
                  <td className="px-5 py-3">{c.people}</td>
                  {(m ? [m.sent_connections, `${m.accepted_connections}${share(m.accepted_connections, m.sent_connections)}`, m.sent_messages, m.sent_inmails, m.replies + m.inmail_replies] : ['—', '—', '—', '—', '—']).map((value, i) => <td key={i} className="px-5 py-3 whitespace-nowrap">{value}</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className={`${card} p-0`}>
        <div className="px-5 py-4 border-b border-line font-semibold">Latest accepts and replies{replies > 0 && ` · ${replies} replied`}</div>
        <div className="max-h-[28rem] overflow-y-auto divide-y divide-line">
          {data.leads.map((l, i) => (
            <div key={i} className="flex flex-wrap items-center gap-4 px-5 py-3">
              <div className="flex-1 min-w-48">
                {l.urn ? <a href={`https://www.linkedin.com/in/${encodeURIComponent(l.urn)}`} target="_blank" rel="noreferrer" className="font-semibold text-sm text-moss underline">{l.name}</a> : <span className="font-semibold text-sm">{l.name}</span>}
                <div className="text-xs text-slate-500 mt-1 break-words">{l.about}</div>
              </div>
              <div className="w-36 text-xs text-slate-500">{l.campaign}</div>
              <div className={`w-20 text-xs font-semibold ${l.replied ? 'text-coral' : 'text-moss'}`}>{l.replied ? 'Replied' : 'Accepted'}</div>
              <div className="w-24 text-xs text-slate-500">{new Date(l.when).toLocaleDateString('en-US', { dateStyle: 'medium' })}</div>
            </div>
          ))}
          {!data.leads.length && <div className="p-8 text-center text-sm text-slate-500">Nothing yet.</div>}
        </div>
      </div>
    </>
  );
}
