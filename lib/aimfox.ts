import { CONNECTION, profiles } from '@/app/reminders';
import { PAGE, TABLE, saveItems, type Row } from '@/lib/item-store';
import { getSupabaseServerClient } from '@/lib/supabase-server';

// Read-only towards Aimfox: nothing here sends or changes anything there. The key lives in its own row, which the browser is never sent.
// The v2 addresses are used because they are plain reads (GET), which a read-only key is allowed to make.
const API = process.env.AIMFOX_API_BASE || 'https://api.aimfox.com';

type Totals = { sent_connections?: number; accepted_connections?: number; sent_messages?: number; replies?: number; sent_inmails?: number; inmail_replies?: number; views?: number };
type Account = { full_name: string };
type Campaign = { id: string; name: string; state: string; completed?: boolean; target_count?: number; created_at?: number | string };
type Lead = { timestamp: string; transition: string; campaign_id?: string; campaign_name?: string; target_id?: string; target?: { urn?: string; full_name?: string; occupation?: string } };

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
}, { sent_connections: 0, accepted_connections: 0, sent_messages: 0, replies: 0, sent_inmails: 0, inmail_replies: 0, views: 0 });

const isReplyEvent = (lead: Lead) => /repl/i.test(lead.transition);
const running = (c: Campaign) => c.state === 'ACTIVE' && !c.completed;

async function inBatches<T>(list: T[], run: (item: T) => Promise<unknown>) {
  for (let i = 0; i < list.length; i += 5) await Promise.all(list.slice(i, i + 5).map(run));
}

async function campaignNumbers(key: string) {
  const { campaigns } = await aimfox<{ campaigns: Campaign[] }>(key, '/campaigns');
  // A campaign that never started has no numbers to ask for. The rest are asked a few at a time.
  const metrics = new Map<string, Totals>();
  await inBatches(campaigns.filter(c => c.state !== 'INIT'), async c => metrics.set(c.id, (await aimfox<{ metrics: Totals }>(key, `/campaigns/${encodeURIComponent(c.id)}/metrics`)).metrics));
  return { campaigns, metrics };
}

const recentLeads = async (key: string) => (await aimfox<{ leads: Lead[] }>(key, '/analytics/recent-leads')).leads;

export async function report(key: string) {
  const [{ accounts }, { campaigns, metrics }, leads] = await Promise.all([
    aimfox<{ accounts: Account[] }>(key, '/accounts'),
    campaignNumbers(key),
    recentLeads(key),
  ]);
  return {
    accounts: accounts.map(a => a.full_name),
    campaigns: [...campaigns]
      .sort((a, b) => Number(running(b)) - Number(running(a)) || Number(metrics.has(b.id)) - Number(metrics.has(a.id)) || new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
      .map(c => ({
        id: c.id,
        name: c.name,
        state: running(c) ? 'Running' : c.completed ? 'Finished' : c.state === 'INIT' ? 'Not started' : c.state === 'PAUSED' ? 'Paused' : c.state,
        people: c.target_count ?? 0,
        metrics: metrics.has(c.id) ? sum([metrics.get(c.id)!]) : null,
      })),
    leads: leads.map(l => ({ when: l.timestamp, replied: isReplyEvent(l), name: l.target?.full_name || 'Unknown', about: l.target?.occupation || '', urn: l.target?.urn || '', campaignId: l.campaign_id || '', campaign: l.campaign_name || '' })),
  };
}

/** One entry a day, for one campaign or all of them. */
export async function trend(key: string, campaignId: string, days: number) {
  const now = Date.now();
  const campaign = campaignId ? `&campaign_id=${encodeURIComponent(campaignId)}` : '';
  const { buckets } = await aimfox<{ buckets: (Totals & { timestamp: number })[] }>(key, `/analytics/interactions?bucket=${encodeURIComponent('1 day')}&from=${now - days * 86400000}&to=${now}${campaign}`);
  return buckets.map(b => ({ time: b.timestamp, ...sum([b]) }));
}

// Only campaigns created from this day on feed the reminders. Older ones are for looking back at.
const REMIND_FROM = Date.parse('2026-12-08T00:00:00+05:30');
const WAITING = ['Accepted', 'Initial DM sent', 'Follow-up 1', 'Follow-up 2', 'Follow-up 3'];
const dayInIndia = (when: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(when);

async function savedPeople() {
  const rows: Row[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await getSupabaseServerClient().from(TABLE).select('id,data').like('id', 'item:p:%').order('id').range(offset, offset + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...data as Row[]);
    if (data.length < PAGE) return rows;
  }
}

const path = (url: unknown) => String(url || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^[a-z]{2,3}\./, '').split(/[?#]/)[0].replace(/\/+$/, '');

/**
 * Puts the people Aimfox reports as accepted or replied into the follow-up reminders.
 * They carry no sent date, so they never count towards the manual daily targets.
 * Someone already saved or deleted is left as they are, except that a new reply stops their follow-ups.
 */
export async function syncPeople() {
  const key = await getKey();
  if (!key) return { added: 0, replied: 0 };
  const [recent, { campaigns: all }] = await Promise.all([recentLeads(key), aimfox<{ campaigns: Campaign[] }>(key, '/campaigns')]);
  const wanted = new Set(all.filter(c => new Date(c.created_at || 0).getTime() >= REMIND_FROM).map(c => c.id));
  const leads = recent.filter(l => wanted.has(l.campaign_id || ''));
  const events = new Map<string, Lead[]>();
  for (const lead of leads) if (/^\d{1,15}$/.test(lead.target_id || '')) events.set(lead.target_id!, [...events.get(lead.target_id!) || [], lead]);
  if (!events.size) return { added: 0, replied: 0 };

  const rows = await savedPeople();
  const byKey = new Map(rows.map(r => [r.id, r.data]));
  const known = new Set(rows.filter(r => !r.data._deleted).map(r => path(r.data.linkedinUrl)));
  const today = dayInIndia(new Date());
  const replied: [string, Row['data']][] = [];
  const fresh: { id: string; latest: Lead; replied: boolean }[] = [];
  for (const [id, list] of events) {
    const latest = [...list].sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0];
    const reply = list.filter(isReplyEvent).map(l => l.timestamp).sort().pop();
    const saved = byKey.get(`item:p:${id}`);
    if (!saved) fresh.push({ id, latest, replied: !!reply });
    else if (!saved._deleted && saved.source === 'Aimfox' && reply && reply > String(saved.aimfoxAt) && WAITING.includes(String(saved.status))) {
      replied.push([`p:${id}`, { ...saved, status: 'In conversation', due: '', aimfoxAt: latest.timestamp, history: { ...saved.history as object, 'In conversation': dayInIndia(new Date(reply)) } }]);
    }
  }

  const added: [string, Row['data']][] = [];
  if (fresh.length) {
    const { campaigns, metrics } = await campaignNumbers(key);
    await inBatches(fresh, async ({ id, latest, replied: answered }) => {
      const { lead } = await aimfox<{ lead: { public_identifier?: string } }>(key, `/leads/${id}`);
      const linkedinUrl = lead.public_identifier ? `linkedin.com/in/${lead.public_identifier}` : '';
      if (!linkedinUrl || known.has(path(linkedinUrl))) return;
      const campaign = campaigns.find(c => c.id === latest.campaign_id);
      // A campaign that sends messages has already written the first one.
      const status = answered ? 'In conversation' : metrics.get(latest.campaign_id || '')?.sent_messages ? 'Initial DM sent' : 'Accepted';
      const check = campaign && running(campaign) ? 'still running, check the chat first' : '';
      added.push([`p:${id}`, {
        id: Number(id),
        name: latest.target?.full_name || 'Unknown',
        linkedinUrl,
        outreachType: CONNECTION,
        profile: profiles[0],
        status,
        due: answered ? '' : today,
        source: 'Aimfox',
        aimfoxAt: latest.timestamp,
        notes: ['Aimfox', latest.campaign_name, check, latest.target?.occupation?.replace(/\s+/g, ' ')].filter(Boolean).join(' · ').slice(0, 300),
        history: { [status]: dayInIndia(new Date(latest.timestamp)) },
      }]);
    });
  }
  // Never overwrite on insert, so someone saved or deleted a moment ago stays that way.
  if (added.length) await saveItems(added, true);
  if (replied.length) await saveItems(replied);
  return { added: added.length, replied: replied.length };
}

export type Report = Awaited<ReturnType<typeof report>>;
export type Day = Awaited<ReturnType<typeof trend>>[number];
