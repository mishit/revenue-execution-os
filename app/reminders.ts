// Reminder rules shared by the screen and the Telegram message.

export type StageDetails = { outreachType?: string; sentOn?: string; linkedinUrl?: string; profile?: string; due?: string; lastMessage?: string; next?: string; callAt?: string; notes?: string; opener?: string; history?: Record<string, string>; used?: Record<string, string>; source?: string };

/** Database values such as FOLLOW_UP_1 become the labels used on screen. */
export function statusLabel(status: string) {
  if (status === 'NOT_CONTACTED' || status === 'REQUEST_SENT') return 'Connection Request Sent';
  if (status === 'REQUEST_ACCEPTED') return 'Accepted';
  if (status === 'Won' || status === 'WON') return 'Closed deal';
  if (!/^[A-Z0-9_]+$/.test(status)) return status;
  const words = status.toLowerCase().replace(/_/g, ' ').replace('follow up', 'follow-up').replace('dm', 'DM');
  return words[0].toUpperCase() + words.slice(1);
}

const dateText = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export function daysFromToday(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return dateText(date);
}

export function addDays(day: string, days: number) {
  const date = new Date(day + 'T00:00');
  date.setDate(date.getDate() + days);
  return dateText(date);
}

export const CONNECTION = 'Connection request';
export const OPEN_PROFILE = 'Open profile message';
export const FOLLOW_UP_GAP = 2; // days after each message
export const profiles = ['Personal LinkedIn', 'Mummy LinkedIn'];
export const DAILY_TARGET = 50; // per LinkedIn account, per day, for each kind of send
export const MONTHLY_TARGET = 3000; // USD collected
export const STALE_DAYS = 21; // an unaccepted request this old should be withdrawn

export const isStale = (r: StageDetails & { status: string }, today = daysFromToday(0)) => r.status === 'Connection Request Sent' && !!r.sentOn && r.sentOn <= addDays(today, -STALE_DAYS);

export const isReply = (status: string) => ['In conversation', 'Responded', 'Positive reply'].includes(status);

/** A follow-up to an accepted connection, as opposed to a first message or a reply. */
export const isFollowUp = (r: StageDetails & { status: string }) => r.status !== 'Accepted' && !isReply(r.status) && !!nextStep(r);

/** The message each status is waiting for. A status names the last message sent. */
const nextMessage: Record<string, { label: string; done: string; to: string }> = {
  Accepted: { label: 'Send first message', done: 'Message sent', to: 'Initial DM sent' },
  'Initial DM sent': { label: 'Follow-up 1', done: 'Follow-up 1 sent', to: 'Follow-up 1' },
  'Follow-up 1': { label: 'Follow-up 2', done: 'Follow-up 2 sent', to: 'Follow-up 2' },
  'Follow-up 2': { label: 'Follow-up 3', done: 'Follow-up 3 sent', to: 'Follow-up 3' },
  'Follow-up 3': { label: 'No reply after 3 follow-ups', done: 'Close', to: 'Not now' },
};

/** What to do next for someone and by when. Falls back to the date sent, so nobody drops off for lack of a date. */
export function nextStep(r: StageDetails & { status: string }, today = daysFromToday(0)) {
  // Anyone who replied is waiting on you. A due date means you have answered and are checking back.
  if (isReply(r.status)) return { label: r.due ? 'Check on the conversation' : 'Reply to them', done: 'Reply sent', to: r.status, due: r.due || today };
  const step = nextMessage[r.status];
  if (!step) return null;
  // Open profile people get no follow-ups until they reply.
  if (r.outreachType === OPEN_PROFILE && r.status !== 'Accepted') return null;
  let due = r.due;
  if (!due && r.status !== 'Accepted' && r.sentOn) due = addDays(r.sentOn, FOLLOW_UP_GAP);
  return { ...step, due: due || today };
}

/** Fields to set when someone enters a status: when the next message falls due. */
export const dueFor = (status: string): StageDetails => ({ due: status === 'Accepted' ? daysFromToday(0) : nextMessage[status] ? daysFromToday(FOLLOW_UP_GAP) : '' });
