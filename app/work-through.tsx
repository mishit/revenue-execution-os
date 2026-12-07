'use client';
import { useState } from 'react';
import { FOLLOW_UP_GAP, ProfileLine, daysFromToday, dueText, isReply, messageFor, nextStep, profilePath, profiles, type StageDetails } from './stages';

type Person = StageDetails & { id: number; name: string; status: string };

const primary = 'rounded-lg bg-moss text-white px-4 py-2 text-sm font-semibold';
const secondary = 'rounded-lg border border-line px-4 py-2 text-sm font-semibold';

/** Everyone due today, one at a time, one account after the other. */
export default function WorkThrough<T extends Person>({ records, templates, onMove, onClose }: { records: T[]; templates: Record<string, string>; onMove: (record: T, status: string, extra?: StageDetails) => void; onClose: () => void }) {
  const queueFor = (account: string) => records
    .filter(r => { const step = nextStep(r); return step && step.due <= daysFromToday(0) && (!account || r.profile === account); })
    .sort((a, b) => (a.profile || '').localeCompare(b.profile || '') * -1 || nextStep(a)!.due.localeCompare(nextStep(b)!.due))
    .map(r => r.id);
  const [account, setAccount] = useState('');
  const [queue, setQueue] = useState(() => queueFor(''));
  const [index, setIndex] = useState(0);
  const record = records.find(r => r.id === queue[index]);
  const step = record && nextStep(record);
  const message = record ? messageFor(record, templates) : '';
  const path = profilePath(record?.linkedinUrl);
  const next = () => setIndex(i => i + 1);
  const choose = (value: string) => { setAccount(value); setQueue(queueFor(value)); setIndex(0); };

  return (
    <dialog ref={el => { if (el && !el.open) el.showModal(); }} onClose={onClose} aria-label="Work through" className="m-auto w-[min(560px,92vw)] rounded-2xl border border-line bg-white p-6 shadow-xl backdrop:bg-black/40">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-bold">Work through</h3>
        <span className="text-xs text-slate-500">{record ? `${index + 1} of ${queue.length}` : ''}</span>
      </div>
      <div className="mt-3 flex gap-2">
        {['', ...profiles].map(value => <button key={value} onClick={() => choose(value)} className={`rounded-lg border border-line px-3 py-1.5 text-xs font-semibold ${account === value ? 'bg-moss text-white' : ''}`}>{value || 'Both accounts'}</button>)}
      </div>
      {record && step ? (
        <div className="mt-5">
          <div className="text-xl font-bold">{record.name}</div>
          <ProfileLine record={record} />
          <div className="mt-3 text-sm"><b>{step.label}</b> · {record.profile || 'Account not set'} · <span className={step.due < daysFromToday(0) ? 'text-coral' : 'text-moss'}>{dueText(step.due)}</span></div>
          {record.lastMessage && <div className="mt-2 text-xs text-slate-500">Last message: {record.lastMessage}</div>}
          <div className="mt-4 rounded-xl bg-[#f5f8f4] p-4 text-sm whitespace-pre-wrap">{message || <span className="text-slate-500">No saved message for this step. You can add one on the Messages page.</span>}</div>
          <button className={`${primary} mt-4 w-full`} onClick={() => {
            if (message) navigator.clipboard.writeText(message).catch(() => undefined);
            if (path.startsWith('linkedin.com/')) window.open(`https://www.${path}`, '_blank', 'noopener');
          }}>{message ? 'Copy message and open profile' : 'Open profile'}</button>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className={primary} onClick={() => { onMove(record, step.to, isReply(record.status) ? { due: daysFromToday(FOLLOW_UP_GAP) } : undefined); next(); }}>{step.done}</button>
            {!isReply(record.status) && <button className={secondary} onClick={() => { onMove(record, 'In conversation'); next(); }}>Replied</button>}
            <button className={secondary} onClick={next}>Skip</button>
          </div>
        </div>
      ) : index < queue.length ? (
        <button className={`${secondary} mt-5`} onClick={next}>Next</button>
      ) : <p className="mt-6 text-sm text-slate-600">{queue.length ? 'That was the last one.' : 'Nothing is due.'}</p>}
      <div className="mt-6 flex justify-end"><button onClick={onClose} className={secondary}>Close</button></div>
    </dialog>
  );
}
