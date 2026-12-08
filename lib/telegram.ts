import { fromItems, type Items, type Workspace } from '@/app/items';
import { CONNECTION, DAILY_TARGET, MONTHLY_TARGET, OPEN_PROFILE, STALE_DAYS, addDays, isReply, nextStep, profiles, statusLabel, type StageDetails } from '@/app/reminders';
import { PAGE, TABLE, splitOldRow, type Row } from '@/lib/item-store';
import { getSupabaseServerClient } from '@/lib/supabase-server';

// The bot token and chat live in their own row, which the browser is never sent.
type Config = { token: string; chatId: number; name: string; messageId?: number; text?: string; nudgeId?: number; nudgeText?: string; nudgeDay?: string };
type Person = StageDetails & { id: number; name: string; status: string };
type Money = { id: number; kind: string; amount: number };

// Only these can be waiting for a message, so the rest are not read.
const WAITING = ['Accepted', 'Initial DM sent', 'Follow-up 1', 'Follow-up 2', 'Follow-up 3', 'Responded', 'Positive reply', 'In conversation'];
const API = process.env.TELEGRAM_API_BASE || 'https://api.telegram.org';
const APP_URL = `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL || 'revenue-execution-os.vercel.app'}`;
const SHOWN = 20;

async function telegram<T>(token: string, method: string, body: object = {}): Promise<T> {
  const response = await fetch(`${API}/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' });
  const result = await response.json() as { ok: boolean; result: T; description?: string };
  if (!result.ok) throw new Error(result.description || 'Telegram refused the request');
  return result.result;
}

async function read<T>(id: string): Promise<T | null> {
  const { data, error } = await getSupabaseServerClient().from(TABLE).select('data').eq('id', id);
  if (error) throw new Error(error.message);
  return (data?.[0]?.data as T) ?? null;
}

async function saveConfig(config: Config) {
  const { error } = await getSupabaseServerClient().from(TABLE).upsert({ id: 'telegram', data: config, version: 1, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

export const getConfig = () => read<Config>('telegram');

type Query = ReturnType<typeof items>;
const items = (prefix: string) => getSupabaseServerClient().from(TABLE).select('id,data').like('id', `item:${prefix}%`);

/** Every matching item, a page at a time. */
async function readAll(prefix: string, filter: (query: Query) => Query = query => query) {
  await splitOldRow();
  const rows: Row[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await filter(items(prefix)).order('id').range(offset, offset + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...data as Row[]);
    if (data.length < PAGE) return rows.filter(row => !row.data._deleted);
  }
}

const people = async (filter: (query: Query) => Query) => (await readAll('p:', filter)).map(row => row.data as unknown as Person);

const todayInIndia = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
const account = (profile = '') => profile.replace(' LinkedIn', '');
const usd = (n: number) => '$' + n.toLocaleString('en-US');

export async function disconnect() {
  const { error } = await getSupabaseServerClient().from(TABLE).delete().eq('id', 'telegram');
  if (error) throw new Error(error.message);
}

/** Finds the chat of whoever last pressed Start on the bot, and remembers it. */
export async function connect(token: string) {
  if (!/^\d+:[A-Za-z0-9_-]{30,}$/.test(token)) throw new Error('That does not look like a bot token. Copy the whole line BotFather gave you.');
  const updates = await telegram<{ message?: { chat: { id: number; type: string; first_name?: string } } }[]>(token, 'getUpdates').catch(() => {
    throw new Error('Telegram did not accept that token.');
  });
  const chat = updates.map(u => u.message?.chat).filter(c => c?.type === 'private').pop();
  if (!chat) throw new Error('Open your new bot in Telegram, press Start, then click Connect again.');
  const name = chat.first_name || 'your chat';
  await telegram(token, 'sendMessage', { chat_id: chat.id, text: 'Connected. Your reminder will arrive here each morning when something is due.' });
  await saveConfig({ token, chatId: chat.id, name });
  return name;
}

/** The morning list: who to message today, and old requests to take back. */
export function reminderText(waiting: Person[], stale: number, now = new Date()) {
  const today = todayInIndia(now);
  const due = waiting
    .flatMap(person => {
      const step = nextStep({ ...person, status: statusLabel(person.status) }, today);
      return step && step.due <= today ? [{ person, step }] : [];
    })
    .sort((a, b) => a.step.due.localeCompare(b.step.due));
  const parts: string[] = [];
  if (due.length) {
    const lines = due.slice(0, SHOWN).map(({ person, step }) => `• ${person.name}: ${step.label}${person.profile ? ` (${account(person.profile)})` : ''}${step.due < today ? ' ⚠️ overdue' : ''}`);
    if (due.length > SHOWN) lines.push(`…and ${due.length - SHOWN} more`);
    parts.push(`${due.length} to message today`, lines.join('\n'));
  }
  if (stale) parts.push(`${stale} connection request${stale > 1 ? 's' : ''} not accepted in ${STALE_DAYS} days. Withdraw on LinkedIn.`);
  return parts.length ? [...parts, APP_URL].join('\n\n') : null;
}

async function morningText() {
  const waiting = await people(query => query.in('data->>status', WAITING));
  const old = await people(query => query.eq('data->>status', 'Connection Request Sent').lte('data->>sentOn', addDays(todayInIndia(), -STALE_DAYS)));
  return reminderText(waiting, old.length);
}

/** What is still to send today, per account. Nothing once every target is met. */
async function nudgeText() {
  const sent = await people(query => query.eq('data->>sentOn', todayInIndia()));
  const lines = profiles.flatMap(profile => {
    const left = ([[CONNECTION, 'connection requests'], [OPEN_PROFILE, 'open profile messages']] as const).flatMap(([type, label]) => {
      const missing = DAILY_TARGET - sent.filter(p => p.profile === profile && (p.outreachType || CONNECTION) === type).length;
      return missing > 0 ? [`${missing} ${label}`] : [];
    });
    return left.length ? [`• ${account(profile)}: ${left.join(', ')}`] : [];
  });
  return lines.length ? `Still to send today\n\n${lines.join('\n')}\n\n${APP_URL}` : null;
}

const send = (config: Config, text: string) => telegram<{ message_id: number }>(config.token, 'sendMessage', { chat_id: config.chatId, text, disable_web_page_preview: true });
const remove = (config: Config, messageId: number) => telegram(config.token, 'deleteMessage', { chat_id: config.chatId, message_id: messageId }).catch(() => undefined);

/** Brings a message already in the chat up to date, or deletes it when there is nothing left to say. */
async function refresh(config: Config, messageId: number, shown: string | undefined, text: string | null) {
  if (!text) { await remove(config, messageId); return {}; }
  if (text !== shown) await telegram(config.token, 'editMessageText', { chat_id: config.chatId, message_id: messageId, text, disable_web_page_preview: true }).catch(() => undefined);
  return { id: messageId, text };
}

/**
 * fresh: the morning run. Removes yesterday's messages and sends a new list if anything is due.
 * Otherwise only the messages already there are edited, or deleted once nothing is left.
 */
export async function updateReminder(fresh = false) {
  const config = await getConfig();
  if (!config) return { connected: false };
  // Between runs there is only something to do if a message is showing.
  if (!fresh && !config.messageId && !config.nudgeId) return { connected: true, sent: false };
  const next = { ...config };
  let sent = false;

  if (fresh) {
    const text = await morningText();
    if (config.messageId) await remove(config, config.messageId);
    if (config.nudgeId) await remove(config, config.nudgeId);
    const message = text ? await send(config, text) : null;
    sent = !!message;
    Object.assign(next, { messageId: message?.message_id, text: text ?? undefined, nudgeId: undefined, nudgeText: undefined });
  } else {
    if (config.messageId) {
      const list = await refresh(config, config.messageId, config.text, await morningText());
      Object.assign(next, { messageId: list.id, text: list.text });
    }
    if (config.nudgeId) {
      // Yesterday's reminder about yesterday's sends is simply removed.
      const nudge = await refresh(config, config.nudgeId, config.nudgeText, config.nudgeDay === todayInIndia() ? await nudgeText() : null);
      Object.assign(next, { nudgeId: nudge.id, nudgeText: nudge.text });
    }
  }
  await saveConfig(next);
  return { connected: true, sent };
}

/** The evening reminder about today's targets. */
export async function sendNudge() {
  const config = await getConfig();
  if (!config) return { connected: false };
  const text = await nudgeText();
  if (config.nudgeId) await remove(config, config.nudgeId);
  const message = text ? await send(config, text) : null;
  await saveConfig({ ...config, nudgeId: message?.message_id, nudgeText: text ?? undefined, nudgeDay: todayInIndia() });
  return { connected: true, sent: !!message };
}

export function weeklyText(everyone: Person[], money: Money[], now = new Date()) {
  const today = todayInIndia(now);
  const from = addDays(today, -6);
  const inWeek = (day?: string) => !!day && day >= from && day <= today;
  const blocks = profiles.map(profile => {
    const mine = everyone.filter(p => p.profile === profile);
    const sent = (type: string) => mine.filter(p => (p.outreachType || CONNECTION) === type && inWeek(p.sentOn)).length;
    // Aimfox's accepts and replies are reported there, not as part of your own sending.
    const manual = mine.filter(p => p.source !== 'Aimfox');
    // Counted on the day it first happened.
    const reached = (match: (status: string) => boolean, list = mine) => list.filter(p => inWeek(Object.entries(p.history || {}).filter(([status]) => match(status)).map(([, day]) => day).sort()[0])).length;
    return [
      account(profile),
      `Sent: ${sent(CONNECTION)} connection requests, ${sent(OPEN_PROFILE)} open profile`,
      `Accepted ${reached(s => s === 'Accepted', manual)} · Replied ${reached(isReply, manual)} · Calls ${reached(s => s === 'Call booked')} · Deals won ${reached(s => s === 'Closed deal')}`,
    ].join('\n');
  });
  const paid = money.filter(m => m.kind === 'Payment received').map(m => ({ day: todayInIndia(new Date(m.id)), amount: m.amount }));
  const total = (match: (day: string) => boolean) => paid.filter(p => match(p.day)).reduce((sum, p) => sum + p.amount, 0);
  const shortDay = (day: string) => new Date(day + 'T00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return [
    `Your week, ${shortDay(from)} to ${shortDay(today)}`,
    ...blocks,
    `Collected this week: ${usd(total(inWeek))}\nThis month: ${usd(total(day => day.slice(0, 7) === today.slice(0, 7)))} of ${usd(MONTHLY_TARGET)}`,
  ].join('\n\n');
}

/** The weekly summary, followed by a backup file that Settings → Restore can read. */
export async function sendWeekly() {
  const config = await getConfig();
  if (!config) return { connected: false };
  const saved: Items = Object.fromEntries((await readAll('')).map(row => [row.id.slice('item:'.length), row.data]));
  const empty: Workspace = { prospects: [], campaigns: [], money: [], edits: {}, hidden: [], templates: {}, library: [] };
  const data = fromItems(saved, empty);
  await send(config, weeklyText(data.prospects as Person[], data.money as Money[]));

  const form = new FormData();
  form.set('chat_id', String(config.chatId));
  form.set('caption', `Backup of ${data.prospects.length} prospects. Keep this file; Settings → Restore from file reads it.`);
  form.set('document', new Blob([JSON.stringify(data)], { type: 'application/json' }), `revenue-os-backup-${todayInIndia()}.json`);
  const response = await fetch(`${API}/bot${config.token}/sendDocument`, { method: 'POST', body: form, cache: 'no-store' });
  const result = await response.json() as { ok: boolean; description?: string };
  if (!result.ok) throw new Error(result.description || 'Telegram refused the backup file');
  return { connected: true, sent: true };
}
