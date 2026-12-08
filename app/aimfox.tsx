'use client';
import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Day, Report } from '@/lib/aimfox';

type Result = { ok: boolean; error?: string; connected?: boolean; report?: Report | null; trend?: Day[]; synced?: { added: number; replied: number } | null };
type Campaign = Report['campaigns'][number];
type Numbers = NonNullable<Campaign['metrics']>;

const call = async (query = '', body?: object) => {
  const response = await fetch(`/api/aimfox${query}`, { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { 'content-type': 'application/json', 'x-private-access-token': localStorage.getItem('private_access_token') || '' }, body: body && JSON.stringify(body) });
  const result = await response.json() as Result;
  if (!result.ok) throw new Error(result.error);
  return result;
};

const card = 'rounded-2xl border border-line bg-white p-5 shadow-sm';
const button = 'rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold';
const periods = [[30, 'Last 30 days'], [90, 'Last 90 days'], [180, 'Last 6 months'], [365, 'Last 12 months']] as const;

const rate = (part: number, whole: number) => whole && part <= whole ? `${(part / whole * 100).toFixed(1).replace(/\.0$/, '')}%` : '';
const of = (part: number, whole: number, what: string) => rate(part, whole) && `${rate(part, whole)} of ${what}`;
const contacted = (c: Campaign, m: Numbers) => Math.min(c.people, m.sent_connections + m.sent_inmails);

type Metric = { key: keyof Numbers; label: string; note: (m: Numbers) => string };
const metrics: Metric[] = [
  { key: 'views', label: 'Profile views', note: () => '' },
  { key: 'sent_connections', label: 'Invites', note: () => '' },
  { key: 'accepted_connections', label: 'Accepted', note: m => of(m.accepted_connections, m.sent_connections, 'invites') },
  { key: 'sent_messages', label: 'Messages', note: m => m.accepted_connections ? `${(m.sent_messages / m.accepted_connections).toFixed(1)} per accept` : '' },
  { key: 'replies', label: 'Replies', note: m => of(m.replies, m.accepted_connections, 'accepted') },
  { key: 'sent_inmails', label: 'Open profile', note: m => m.sent_inmails ? `${m.inmail_replies} replied${rate(m.inmail_replies, m.sent_inmails) && ` (${rate(m.inmail_replies, m.sent_inmails)})`}` : '' },
];

const empty: Numbers = { sent_connections: 0, accepted_connections: 0, sent_messages: 0, replies: 0, sent_inmails: 0, inmail_replies: 0, views: 0 };
const add = (a: Numbers, b: Numbers) => Object.fromEntries(Object.keys(empty).map(k => [k, a[k as keyof Numbers] + b[k as keyof Numbers]])) as Numbers;
const shortDate = (time: number) => new Date(time).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/** Days as they come for a month; whole weeks for longer, so the bars stay readable. */
function series(days: Day[], key: keyof Numbers) {
  const size = days.length > 45 ? 7 : 1;
  return Array.from({ length: Math.ceil(days.length / size) }, (_, i) => {
    // Cut from the newest end, so the latest week is a full one.
    const end = days.length - (Math.ceil(days.length / size) - 1 - i) * size;
    const group = days.slice(Math.max(0, end - size), end);
    return { label: shortDate(group[0].time), value: group.reduce((sum, d) => sum + d[key], 0), size };
  });
}

function Figure({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className="text-2xl font-bold mt-1">{value}</div>
      <div className="text-xs text-slate-500 mt-1">{note}</div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-4 border-t border-line pt-3">
      <div className="text-sm font-semibold">{title}</div>
      <div className="grid grid-cols-4 gap-3 mt-2">{children}</div>
    </div>
  );
}

const Badge = ({ state }: { state: string }) => <span className={`rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${state === 'Running' ? 'bg-[#edf5ef] text-moss' : 'bg-slate-100 text-slate-600'}`}>{state}</span>;

/** What Aimfox's automated campaigns are doing, all together or one at a time. */
export default function Aimfox({ onAdded }: { onAdded: () => void }) {
  const [state, setState] = useState<Result | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [campaignId, setCampaignId] = useState('');
  const [days, setDays] = useState<number>(180);
  const [daily, setDaily] = useState<Day[] | null>(null);
  const [metric, setMetric] = useState<keyof Numbers>('sent_connections');
  const [loads, setLoads] = useState(0);

  const run = async (action?: object) => {
    setBusy(true);
    setError('');
    try {
      if (action) await call('', action);
      const next = await call();
      setState(next);
      setLoads(n => n + 1);
      if (next.synced?.added || next.synced?.replied) onAdded();
    } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong'); }
    setBusy(false);
  };
  useEffect(() => { run(); }, []);

  const connected = !!state?.report;
  useEffect(() => {
    if (!connected) return;
    let stale = false;
    setDaily(null);
    call(`?days=${days}&campaign=${campaignId}`).then(r => { if (!stale) setDaily(r.trend || []); }).catch(e => { if (!stale) { setDaily([]); setError(e.message); } });
    return () => { stale = true; };
  }, [connected, campaignId, days, loads]);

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

  const campaign = data.campaigns.find(c => c.id === campaignId);
  const started = data.campaigns.filter(c => c.metrics);
  const waiting = data.campaigns.filter(c => !c.metrics);
  const totals = (daily || []).reduce<Numbers>(add, empty);
  const chosen = metrics.find(m => m.key === metric)!;
  const points = daily?.length ? series(daily, metric) : [];
  const leads = data.leads.filter(l => !campaignId || l.campaignId === campaignId);
  const m = campaign?.metrics;
  const added = state?.synced;

  return (
    <>
      {problem}
      {!!(added?.added || added?.replied) && <p className="mb-4 rounded-xl bg-moss-soft px-4 py-3 text-sm text-moss font-semibold">{added.added > 0 && `${added.added} ${added.added === 1 ? 'person' : 'people'} from Aimfox added to your reminders. `}{added.replied > 0 && `${added.replied} replied and moved to Conversations.`}</p>}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <select aria-label="Campaign" value={campaignId} onChange={e => setCampaignId(e.target.value)} className={`${button} max-w-full`}>
          <option value="">All campaigns</option>
          {data.campaigns.map(c => <option key={c.id} value={c.id}>{c.name} ({c.state})</option>)}
        </select>
        <select aria-label="Period" value={days} onChange={e => setDays(Number(e.target.value))} className={button}>
          {periods.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <button disabled={busy} className={button} onClick={() => run()}>{busy ? 'Loading…' : 'Refresh'}</button>
        <button disabled={busy} className={`${button} ml-auto`} onClick={() => { if (window.confirm('Remove the Aimfox key from this app?')) run({ action: 'disconnect' }); }}>Disconnect</button>
      </div>

      <div className={`${card} mb-4`}>
        <div className="metrics grid grid-cols-6 gap-3">
          {metrics.map(item => (
            <button key={item.key} aria-pressed={metric === item.key} onClick={() => setMetric(item.key)} className={`rounded-xl border p-3 text-left ${metric === item.key ? 'border-line bg-moss-soft' : 'border-line bg-white'}`}>
              <div className="text-xs text-slate-500">{item.label}</div>
              <div className="text-2xl font-bold mt-1">{daily ? totals[item.key] : '…'}</div>
              <div className="text-xs text-slate-500 mt-1 min-h-4">{daily ? item.note(totals) : ''}</div>
            </button>
          ))}
        </div>
        <div className="text-sm font-semibold mt-5">{chosen.label} {points[0]?.size === 7 ? 'per week' : 'per day'}</div>
        <div className="h-56 mt-2">
          {daily ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={points}>
                <CartesianGrid vertical={false} stroke="#e7ece7" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={16} fontSize={12} />
                <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={36} fontSize={12} />
                <Tooltip cursor={{ fill: '#edf5ef' }} />
                <Bar dataKey="value" name={chosen.label} fill="#245944" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          ) : <div className="text-sm text-slate-500">Loading…</div>}
        </div>
      </div>

      {campaign ? (
        <div className={`${card} mb-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-lg">{campaign.name} <Badge state={campaign.state} /></h3>
            <button className={button} onClick={() => setCampaignId('')}>All campaigns</button>
          </div>
          <p className="text-xs text-slate-500 mt-1">Since the campaign began</p>
          {m ? (
            <>
              <Group title="The list">
                <Figure label="People" value={campaign.people} />
                <Figure label="Contacted" value={contacted(campaign, m)} note={of(contacted(campaign, m), campaign.people, 'the list')} />
                <Figure label="Still to contact" value={campaign.people - contacted(campaign, m)} note={of(campaign.people - contacted(campaign, m), campaign.people, 'the list')} />
                <Figure label="Profile views" value={m.views} note={of(m.views, campaign.people, 'the list')} />
              </Group>
              <Group title="Connection requests">
                <Figure label="Sent" value={m.sent_connections} note={of(m.sent_connections, campaign.people, 'the list')} />
                <Figure label="Accepted" value={m.accepted_connections} note={of(m.accepted_connections, m.sent_connections, 'sent')} />
                <Figure label="Messages after accept" value={m.sent_messages} note={m.accepted_connections ? `${(m.sent_messages / m.accepted_connections).toFixed(1)} per accept` : ''} />
                <Figure label="Replied" value={m.replies} note={of(m.replies, m.accepted_connections, 'accepted')} />
              </Group>
              <Group title="Open profile (no request needed)">
                <Figure label="Sent" value={m.sent_inmails} note={of(m.sent_inmails, campaign.people, 'the list')} />
                <Figure label="Replied" value={m.inmail_replies} note={of(m.inmail_replies, m.sent_inmails, 'sent')} />
              </Group>
            </>
          ) : <p className="text-sm text-slate-500 mt-4">Not started yet. {campaign.people} people are in its list.</p>}
        </div>
      ) : (
        <>
          <div className="board grid grid-cols-2 gap-4 mb-4">
            {started.map(c => {
              const n = c.metrics!;
              return (
                <div key={c.id} className={card}>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold">{c.name} <Badge state={c.state} /></h3>
                    <button className="rounded-lg bg-moss text-white px-3 py-1.5 text-xs font-semibold" onClick={() => { setCampaignId(c.id); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Open</button>
                  </div>
                  <p className="text-xs text-slate-500 mt-2">{contacted(c, n)} of {c.people} contacted{rate(contacted(c, n), c.people) && ` (${rate(contacted(c, n), c.people)})`}</p>
                  <Group title="Connection requests">
                    <Figure label="Sent" value={n.sent_connections} />
                    <Figure label="Accepted" value={rate(n.accepted_connections, n.sent_connections) || '—'} note={`${n.accepted_connections} accepted`} />
                    <Figure label="Replied" value={rate(n.replies, n.accepted_connections) || '—'} note={`${n.replies} of ${n.accepted_connections} accepted`} />
                  </Group>
                  <Group title="Open profile">
                    <Figure label="Sent" value={n.sent_inmails} />
                    <Figure label="Replied" value={rate(n.inmail_replies, n.sent_inmails) || '—'} note={`${n.inmail_replies} replied`} />
                  </Group>
                </div>
              );
            })}
          </div>
          {waiting.length > 0 && <div className={`${card} mb-4 text-sm`}><b>Not started ({waiting.length}):</b> <span className="text-slate-600">{waiting.map(c => `${c.name} (${c.people})`).join(', ')}</span></div>}
        </>
      )}
      <p className="text-xs text-slate-500 mb-4">Open profile counts the InMails your campaigns send to open profiles. A reply is any answer, including a polite no or an auto-reply.</p>

      <div className={`${card} p-0`}>
        <div className="px-5 py-4 border-b border-line font-semibold">Latest accepts and replies ({leads.length})</div>
        <div className="max-h-[28rem] overflow-y-auto divide-y divide-line">
          {leads.map((l, i) => (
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
          {!leads.length && <div className="p-8 text-center text-sm text-slate-500">Nothing recent.</div>}
        </div>
      </div>
    </>
  );
}
