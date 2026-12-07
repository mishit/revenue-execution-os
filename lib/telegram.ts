import { nextStep, statusLabel, type StageDetails } from '@/app/reminders';
import { PAGE, TABLE, splitOldRow } from '@/lib/item-store';
import { getSupabaseServerClient } from '@/lib/supabase-server';

// The bot token and chat live in their own row, which the browser is never sent.
type Config = { token: string; chatId: number; name: string; messageId?: number; text?: string };
type Person = StageDetails & { id: number; name: string; status: string };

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

async function waitingPeople() {
  await splitOldRow();
  const people: Person[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await getSupabaseServerClient().from(TABLE).select('data').like('id', 'item:p:%').in('data->>status', WAITING).order('id').range(offset, offset + PAGE - 1);
    if (error) throw new Error(error.message);
    people.push(...data.map(row => row.data as Person));
    if (data.length < PAGE) return people;
  }
}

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

export function reminderText(people: Person[], now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
  const due = people
    .flatMap(person => {
      const step = nextStep({ ...person, status: statusLabel(person.status) }, today);
      return step && step.due <= today ? [{ person, step }] : [];
    })
    .sort((a, b) => a.step.due.localeCompare(b.step.due));
  if (!due.length) return null;
  const lines = due.slice(0, SHOWN).map(({ person, step }) => `• ${person.name}: ${step.label}${person.profile ? ` (${person.profile.replace(' LinkedIn', '')})` : ''}${step.due < today ? ' ⚠️ overdue' : ''}`);
  if (due.length > SHOWN) lines.push(`…and ${due.length - SHOWN} more`);
  return `${due.length} to message today\n\n${lines.join('\n')}\n\n${APP_URL}`;
}

/**
 * fresh: the morning run. Removes yesterday's message and sends a new one if anything is due.
 * Otherwise only the message already there is edited, or deleted once nothing is left.
 */
export async function updateReminder(fresh = false) {
  const config = await getConfig();
  if (!config) return { connected: false };
  // Between morning runs there is only something to do if a message is showing.
  if (!fresh && !config.messageId) return { connected: true, sent: false };
  const text = reminderText(await waitingPeople());
  const { token, chatId, messageId } = config;
  const remove = () => telegram(token, 'deleteMessage', { chat_id: chatId, message_id: messageId }).catch(() => undefined);

  if (fresh) {
    if (messageId) await remove();
    const sent = text ? await telegram<{ message_id: number }>(token, 'sendMessage', { chat_id: chatId, text, disable_web_page_preview: true }) : null;
    await saveConfig({ ...config, messageId: sent?.message_id, text: text ?? undefined });
    return { connected: true, sent: !!sent };
  }

  if (text === config.text) return { connected: true, sent: false };
  if (text) await telegram(token, 'editMessageText', { chat_id: chatId, message_id: messageId, text, disable_web_page_preview: true });
  else await remove();
  await saveConfig({ ...config, messageId: text ? messageId : undefined, text: text ?? undefined });
  return { connected: true, sent: false };
}
