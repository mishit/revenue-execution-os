'use client';
import { useState } from 'react';
import Composer, { type Template } from './composer';
import { FOLLOW_UP_GAP, ProfileLine, daysFromToday, dueText, isReply, nextStep, profiles, type StageDetails } from './stages';

type Person = StageDetails & { id: number; name: string; status: string };

const primary = 'rounded-lg bg-moss text-white px-4 py-2 text-sm font-semibold';
const secondary = 'rounded-lg border border-line px-4 py-2 text-sm font-semibold';

/** Writing to people one at a time: everyone due today, or only the person asked for. */
export default function WorkThrough<T extends Person>({ records, only, templates, library, onMove, onClose }: { records: T[]; only?: number; templates: Record<string, string>; library: Template[]; onMove: (record: T, status: string, extra?: StageDetails) => void; onClose: () => void }) {
  const queueFor = (account: string) => records
    .filter(r => { const step = nextStep(r); return step && step.due <= daysFromToday(0) && (!account || r.profile === account); })
    .sort((a, b) => (a.profile || '').localeCompare(b.profile || '') * -1 || nextStep(a)!.due.localeCompare(nextStep(b)!.due))
    .map(r => r.id);
  const [account, setAccount] = useState('');
  const [queue, setQueue] = useState(() => only ? [only] : queueFor(''));
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState('');
  const record = records.find(r => r.id === queue[index]);
  const step = record && nextStep(record);
  const next = () => { setPicked(''); if (only) onClose(); else setIndex(i => i + 1); };
  const choose = (value: string) => { setAccount(value); setQueue(queueFor(value)); setIndex(0); setPicked(''); };
  const title = only ? 'Write message' : 'Work through';

  return (
    <dialog ref={el => { if (el && !el.open) el.showModal(); }} onClose={onClose} aria-label={title} className="m-auto w-[min(560px,92vw)] rounded-2xl border border-line bg-white p-6 shadow-xl backdrop:bg-black/40">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-bold">{title}</h3>
        <span className="text-xs text-slate-500">{record && !only ? `${index + 1} of ${queue.length}` : ''}</span>
      </div>
      {!only && (
        <div className="mt-3 flex flex-wrap gap-2">
          {['', ...profiles].map(value => <button key={value} onClick={() => choose(value)} className={`rounded-lg border border-line px-3 py-1.5 text-xs font-semibold ${account === value ? 'bg-moss text-white' : ''}`}>{value || 'Both accounts'}</button>)}
        </div>
      )}
      {record ? (
        <div className="mt-5">
          <div className="text-xl font-bold">{record.name}</div>
          <ProfileLine record={record} />
          <div className="mt-3 text-sm">
            <b>{step?.label || record.status}</b> · {record.profile || 'Account not set'}
            {step && <> · <span className={step.due < daysFromToday(0) ? 'text-coral' : 'text-moss'}>{dueText(step.due)}</span></>}
          </div>
          {record.lastMessage && <div className="mt-2 text-xs text-slate-500">Last message: {record.lastMessage}</div>}
          <Composer key={record.id} record={record} templates={templates} library={library} onPick={setPicked} />
          {step && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button className={primary} onClick={() => {
                // Remember which template went out, so results can be compared later.
                onMove(record, step.to, { ...(isReply(record.status) ? { due: daysFromToday(FOLLOW_UP_GAP) } : {}), ...(picked ? { used: { ...record.used, [step.label]: picked } } : {}) });
                next();
              }}>{step.done}</button>
              {!isReply(record.status) && <button className={secondary} onClick={() => { onMove(record, 'In conversation'); next(); }}>Replied</button>}
              {!only && <button className={secondary} onClick={next}>Skip</button>}
            </div>
          )}
        </div>
      ) : index < queue.length ? (
        <button className={`${secondary} mt-5`} onClick={next}>Next</button>
      ) : <p className="mt-6 text-sm text-slate-600">{queue.length ? 'That was the last one.' : 'Nothing is due.'}</p>}
      <div className="mt-6 flex justify-end"><button onClick={onClose} className={secondary}>Close</button></div>
    </dialog>
  );
}
