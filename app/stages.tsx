'use client';
import type { Field } from './add-form';

export type StagePage = 'Outreach' | 'Follow ups' | 'Conversations' | 'Calls';

export type StageDetails = { outreachType?: string; sentOn?: string; linkedinUrl?: string; profile?: string; due?: string; lastMessage?: string; next?: string; callAt?: string; notes?: string };

type StageRecord = StageDetails & { id: number; name: string; title: string; status: string };

export const allStatuses = ['Connection Request Sent', 'Accepted', 'Initial DM sent', 'Follow-up 1', 'Follow-up 2', 'Follow-up 3', 'Responded', 'Positive reply', 'In conversation', 'Call booked', 'Call attended', 'No show', 'Proposal sent', 'Closed deal', 'Declined service', 'Not now'];

export const pageStatuses: Record<StagePage, string[]> = {
  Outreach: ['Connection Request Sent', 'Accepted', 'Initial DM sent'],
  'Follow ups': ['Initial DM sent', 'Follow-up 1', 'Follow-up 2', 'Follow-up 3'],
  Conversations: ['In conversation', 'Responded', 'Positive reply'],
  Calls: ['Call booked', 'Call attended', 'No show'],
};

export const isStagePage = (page: string): page is StagePage => page in pageStatuses;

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

export const CONNECTION = 'Connection request';
export const OPEN_PROFILE = 'Open profile message';
export const DAILY_TARGET = 50; // per LinkedIn account, per day, for each kind of send
export const sendTypes = [[OPEN_PROFILE, 'Open profile'], [CONNECTION, 'Connection requests']];
export const profiles = ['Personal LinkedIn', 'Mummy LinkedIn'];

/** One form of each profile address, so the same person is recognised however the link was pasted. */
export const profilePath = (url = '') => url.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^[a-z]{2,3}\./, '').split(/[?#]/)[0].replace(/\/+$/, '');

export const urlField = (value?: string, required = false): Field => ({ name: 'linkedinUrl', label: 'LinkedIn URL', value, required, pattern: '\\s*([Hh][Tt][Tt][Pp][Ss]?://)?([A-Za-z]{2,3}\\.)?[Ll]inked[Ii]n\\.com/in/\\S+\\s*', hint: 'https://www.linkedin.com/in/name' });

export function ProfileLine({ record }: { record: { linkedinUrl?: string; title: string } }) {
  const path = profilePath(record.linkedinUrl);
  return (
    <div className="text-xs text-slate-500 mt-1 break-all">
      {path.startsWith('linkedin.com/') ? <a href={`https://www.${path}`} target="_blank" rel="noreferrer" className="text-moss underline">{path.replace('linkedin.com', '')}</a> : 'No LinkedIn URL'}
      {record.title && record.title !== '—' ? ` · ${record.title}` : ''}
    </div>
  );
}

export function SendCounts({ records }: { records: StageDetails[] }) {
  return (
    <div className="grid grid-cols-4 gap-4 mb-4">
      {sendTypes.flatMap(([type, label]) => profiles.map(profile => {
        const sent = sentToday(records, type, profile);
        return (
          <div key={type + profile} className="rounded-2xl border border-line bg-white p-5 shadow-sm">
            <div className="text-sm text-slate-500">{label} today · {profile}</div>
            <div className="text-3xl font-bold mt-2">{sent} / {DAILY_TARGET}</div>
            <div className="text-xs text-slate-500 mt-2">{Math.max(0, DAILY_TARGET - sent)} left today</div>
          </div>
        );
      }))}
    </div>
  );
}

export const startingStatus: Record<string, string> = { [CONNECTION]: 'Connection Request Sent', [OPEN_PROFILE]: 'Initial DM sent' };

export const sentToday = (records: StageDetails[], type: string, profile: string) => records.filter(r => (r.outreachType || CONNECTION) === type && r.profile === profile && r.sentOn === daysFromToday(0)).length;

/** Which list a status shows up in, for the message after saving. */
export const listedUnder = (status: string) => Object.entries(pageStatuses).find(([, list]) => list.includes(status))?.[0] || 'Prospects';

export const FOLLOW_UP_GAP = 2; // days after each message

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
export function nextStep(r: StageDetails & { status: string }) {
  // Anyone who replied is waiting on you. A due date means you have answered and are checking back.
  if (isReply(r.status)) return { label: r.due ? 'Check on the conversation' : 'Reply to them', done: 'Reply sent', to: r.status, due: r.due || daysFromToday(0) };
  const step = nextMessage[r.status];
  if (!step) return null;
  // Open profile people get no follow-ups until they reply.
  if (r.outreachType === OPEN_PROFILE && r.status !== 'Accepted') return null;
  let due = r.due;
  if (!due && r.status !== 'Accepted' && r.sentOn) {
    const date = new Date(r.sentOn + 'T00:00');
    date.setDate(date.getDate() + FOLLOW_UP_GAP);
    due = dateText(date);
  }
  return { ...step, due: due || daysFromToday(0) };
}

/** Fields to set when someone enters a status: when the next message falls due. */
export const dueFor = (status: string): StageDetails => ({ due: status === 'Accepted' ? daysFromToday(0) : nextMessage[status] ? daysFromToday(FOLLOW_UP_GAP) : '' });

export const dueText = (due: string) => {
  const late = Math.round((Date.parse(daysFromToday(0)) - Date.parse(due)) / 86400000);
  return late > 0 ? `${late} day${late > 1 ? 's' : ''} overdue` : late === 0 ? 'Today' : showDate(due);
};

export function detailFields(page: StagePage, r: StageDetails = {}): Field[] {
  if (page === 'Outreach') return [
    { name: 'outreachType', label: 'Outreach type', options: [CONNECTION, OPEN_PROFILE], value: r.outreachType },
    { name: 'profile', label: 'Sent from', options: profiles, value: r.profile },
    { name: 'sentOn', label: 'Date sent', type: 'date', value: r.sentOn },
    { name: 'next', label: 'Next action', value: r.next },
  ];
  if (page === 'Follow ups') return [{ name: 'due', label: 'Due date', type: 'date', value: r.due }];
  if (page === 'Conversations') return [
    { name: 'lastMessage', label: 'Last message', value: r.lastMessage },
    { name: 'next', label: 'Next step', value: r.next },
  ];
  return [
    { name: 'callAt', label: 'Call date and time', type: 'datetime-local', value: r.callAt },
    { name: 'notes', label: 'Prep notes', value: r.notes },
  ];
}

const showDate = (value?: string) => value ? new Date(value.includes('T') ? value : value + 'T00:00').toLocaleString('en-US', value.includes('T') ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' }) : 'Not set';

const columns: Record<StagePage, { heading: string; cells: [string, (r: StageRecord) => string][] }> = {
  Outreach: { heading: 'Sent, awaiting next step', cells: [['Type', r => r.outreachType || CONNECTION], ['Sent from', r => r.profile || 'Not set'], ['Date sent', r => showDate(r.sentOn)], ['Next action', r => r.next || '—']] },
  'Follow ups': { heading: 'Waiting for a follow-up', cells: [['Next step', r => nextStep(r)?.label || '—'], ['Due', r => dueText(nextStep(r)?.due || '')], ['Sent from', r => r.profile || 'Not set']] },
  Conversations: { heading: 'Open conversations', cells: [['Last message', r => r.lastMessage || '—'], ['Next step', r => r.next || '—']] },
  Calls: { heading: 'Calls', cells: [['Date and time', r => showDate(r.callAt)], ['Prep notes', r => r.notes || '—']] },
};

type Actions<T> = { onMove: (record: T, status: string, extra?: StageDetails) => void; onBook: (record: T) => void; onEdit: (record: T) => void; onDelete: (record: T) => void };

const primary = 'rounded-lg bg-moss text-white px-3 py-2 text-xs font-semibold';
const secondary = 'rounded-lg border border-line px-3 py-2 text-xs font-semibold';

function buttons<T extends StageRecord>(page: StagePage, r: T, { onMove, onBook }: Actions<T>) {
  const button = (label: string, onClick: () => void, className = primary) => <button key={label} onClick={onClick} className={className}>{label}</button>;
  const replied = button('Replied', () => onMove(r, 'In conversation'), secondary);
  const step = nextStep(r);
  const sent = () => step && button(step.done, () => onMove(r, step.to));

  if (page === 'Outreach') {
    if (r.status === 'Connection Request Sent') return [button('Mark accepted', () => onMove(r, 'Accepted', { next: 'Send initial DM' }))];
    if (r.status === 'Accepted') return [button('Mark DM sent', () => onMove(r, 'Initial DM sent', { next: 'Wait for reply' })), replied];
    return [replied];
  }
  if (page === 'Follow ups') return [sent(), replied];
  if (page === 'Conversations') return [button('Book call', () => onBook(r)), step && step.due <= daysFromToday(0) && button('Reply sent', () => onMove(r, r.status, { due: daysFromToday(FOLLOW_UP_GAP) }), secondary)];
  if (r.status === 'Call booked') return [button('Attended', () => onMove(r, 'Call attended')), button('No-show', () => onMove(r, 'No show'), secondary)];
  if (r.status === 'No show') return [button('Rebook', () => onBook(r))];
  return [button('Proposal sent', () => onMove(r, 'Proposal sent'))];
}

export function StageTable<T extends StageRecord>({ page, records, ...actions }: { page: StagePage; records: T[] } & Actions<T>) {
  const { heading, cells } = columns[page];
  const rows = records.filter(r => pageStatuses[page].includes(r.status) && (page !== 'Follow ups' || nextStep(r)));
  if (page === 'Follow ups') rows.sort((a, b) => (nextStep(a)?.due || '').localeCompare(nextStep(b)?.due || ''));
  return (
    <div className="rounded-2xl border border-line bg-white shadow-sm overflow-x-auto">
      <div className="px-5 py-4 border-b border-line font-semibold">{heading} ({rows.length})</div>
      {rows.length ? (
        <table className="w-full text-left text-sm">
          <thead className="text-[11px] uppercase tracking-wide text-slate-500">
            <tr>{['Prospect', 'Status', ...cells.map(([label]) => label), 'Actions'].map(label => <th key={label} className="px-5 py-3 font-semibold">{label}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.id} className="border-t border-line">
                <td className="px-5 py-4"><div className="font-semibold">{r.name}</div><ProfileLine record={r} /></td>
                <td className="px-5 py-4"><span className="rounded-full bg-[#edf5ef] text-moss px-2.5 py-1 text-xs font-semibold whitespace-nowrap">{r.status}</span></td>
                {cells.map(([label, value]) => <td key={label} className="px-5 py-4 text-xs text-slate-600">{value(r)}</td>)}
                <td className="px-5 py-4"><div className="flex flex-wrap gap-2">{buttons(page, r, actions)}<button onClick={() => actions.onEdit(r)} className={secondary}>Edit</button><button onClick={() => actions.onDelete(r)} className={`${secondary} text-coral`}>Delete</button></div></td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <div className="p-8 text-center text-sm text-slate-500">Nothing here right now.</div>}
    </div>
  );
}

/** The reminder list: everyone whose message is due today or overdue, oldest first. */
export function DueList<T extends StageRecord>({ records, onMove }: { records: T[]; onMove: (record: T, status: string, extra?: StageDetails) => void }) {
  const today = daysFromToday(0);
  const rows = records.flatMap(record => {
    const step = nextStep(record);
    return step && step.due <= today ? [{ record, step }] : [];
  }).sort((a, b) => a.step.due.localeCompare(b.step.due));
  return (
    <div className={`rounded-2xl border bg-white shadow-sm mb-5 ${rows.length ? 'border-coral' : 'border-line'}`}>
      <div className="px-5 py-4 border-b border-line">
        <h2 className="font-bold text-lg">{rows.length ? `${rows.length} to message today` : 'No follow-ups due'}</h2>
        <p className="text-xs text-slate-500 mt-1">{rows.length ? 'Clear these before sending anything new.' : 'People appear here when their next message is due.'}</p>
      </div>
      {rows.length > 0 && (
        <div className="max-h-96 overflow-y-auto">
          {rows.map(({ record, step }) => (
            <div key={record.id} className="flex flex-wrap items-center gap-4 border-t border-line px-5 py-3">
              <div className="flex-1 min-w-48"><div className="font-semibold text-sm">{record.name}</div><ProfileLine record={record} /></div>
              <div className="w-44 text-sm">{step.label}<div className="text-xs text-slate-500">{record.profile || ''}</div></div>
              <div className={`w-28 text-xs font-semibold ${step.due < today ? 'text-coral' : 'text-moss'}`}>{dueText(step.due)}</div>
              <div className="flex gap-2">
                <button onClick={() => onMove(record, step.to, isReply(record.status) ? { due: daysFromToday(FOLLOW_UP_GAP) } : undefined)} className={primary}>{step.done}</button>
                {!isReply(record.status) && <button onClick={() => onMove(record, 'In conversation')} className={secondary}>Replied</button>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
