import { TABLE } from '@/lib/item-store';
import { getSupabaseServerClient } from '@/lib/supabase-server';

// Read-only: nothing here sends or changes anything in Aimfox. The key lives in its own row, which the browser is never sent.
// The v2 addresses are used because they are plain reads (GET), which a read-only key is allowed to make.
const API = process.env.AIMFOX_API_BASE || 'https://api.aimfox.com';
const DAYS = 30;

type Totals = { sent_connections?: number; accepted_connections?: number; sent_messages?: number; replies?: number; sent_inmails?: number; inmail_replies?: number };
type Account = { full_name: string };
type Campaign = { id: string; name: string; state: string; completed?: boolean; target_count?: number; created_at?: number | string };
type Lead = { timestamp: string; transition: string; campaign_name?: string; target?: { urn?: string; full_name?: string; occupation?: string } };

async function aimfox<T>(key: string, path: string): Promise<T> {
  const response = await fetch(`${API}/api/v2${path}`, { headers: { authorization: `Bearer ${key}` }, cache: 'no-store' });
  if (response.status === 401) throw new Error('Aimfox did not accept the key. Create a new one and connect again.');
  if (response.status === 429) throw new Error('Aimfox is busy. Wait a minute, then refresh.');
  if (!response.ok) throw new Error(`Aimfox answered with an error (${response.status}).`);
  return await response.json() as T;
}

export async function getKey() {
  const { data, error } = await getSupabaseServerClient().from(TABLE).select('data').eq('id', 'aimfox');
  if (error) throw new Error(error.message);
  return (data?.[0]?.data as { key?: string } | undefined)?.key ?? null;
}

/** Saves the key only once Aimfox has accepted it. */
export async function connect(key: string) {
  if (!/^[A-Za-z0-9._\-]{10,2000}$/.test(key)) throw new Error('That does not look like an Aimfox API key.');
  await aimfox(key, '/accounts');
  const { error } = await getSupabaseServerClient().from(TABLE).upsert({ id: 'aimfox', data: { key }, version: 1, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

export async function disconnect() {
  const { error } = await getSupabaseServerClient().from(TABLE).delete().eq('id', 'aimfox');
  if (error) throw new Error(error.message);
}

const sum = (list: Totals[]) => list.reduce<Required<Totals>>((total, item) => {
  for (const name of Object.keys(total) as (keyof Totals)[]) total[name] += item[name] || 0;
  return total;
}, { sent_connections: 0, accepted_connections: 0, sent_messages: 0, replies: 0, sent_inmails: 0, inmail_replies: 0 });

export async function report(key: string) {
  const now = Date.now();
  const [{ accounts }, { campaigns }, { buckets }, { leads }] = await Promise.all([
    aimfox<{ accounts: Account[] }>(key, '/accounts'),
    aimfox<{ campaigns: Campaign[] }>(key, '/campaigns'),
    aimfox<{ buckets: Totals[] }>(key, `/analytics/interactions?bucket=${encodeURIComponent('1 day')}&from=${now - DAYS * 86400000}&to=${now}`),
    aimfox<{ leads: Lead[] }>(key, '/analytics/recent-leads'),
  ]);
  // A campaign that never started has no numbers to ask for. The rest are asked a few at a time.
  const started = campaigns.filter(c => c.state !== 'INIT');
  const metrics = new Map<string, Totals>();
  for (let i = 0; i < started.length; i += 5) {
    await Promise.all(started.slice(i, i + 5).map(async c => metrics.set(c.id, (await aimfox<{ metrics: Totals }>(key, `/campaigns/${encodeURIComponent(c.id)}/metrics`)).metrics)));
  }
  const running = (c: Campaign) => c.state === 'ACTIVE' && !c.completed;
  return {
    accounts: accounts.map(a => a.full_name),
    days: DAYS,
    totals: sum(buckets),
    campaigns: [...campaigns]
      .sort((a, b) => Number(running(b)) - Number(running(a)) || Number(metrics.has(b.id)) - Number(metrics.has(a.id)) || new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
      .map(c => ({
        id: c.id,
        name: c.name,
        state: running(c) ? 'Running' : c.completed ? 'Finished' : c.state === 'INIT' ? 'Not started' : c.state === 'PAUSED' ? 'Paused' : c.state,
        people: c.target_count ?? 0,
        metrics: metrics.has(c.id) ? sum([metrics.get(c.id)!]) : null,
      })),
    leads: leads.slice(0, 30).map(l => ({ when: l.timestamp, replied: /repl/i.test(l.transition), name: l.target?.full_name || 'Unknown', about: l.target?.occupation || '', urn: l.target?.urn || '', campaign: l.campaign_name || '' })),
  };
}

export type Report = Awaited<ReturnType<typeof report>>;
