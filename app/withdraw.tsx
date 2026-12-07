'use client';
import { useState } from 'react';
import { ProfileLine, STALE_DAYS, ShowMore, isStale, type StageDetails } from './stages';

type Person = StageDetails & { id: number; name: string; status: string };

const button = 'rounded-lg border border-line px-3 py-2 text-xs font-semibold';

/** Connection requests old enough to take back. Withdrawing itself is done on LinkedIn. */
export default function Withdraw<T extends Person>({ records, onMark }: { records: T[]; onMark: (people: T[], status: string) => void }) {
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(100);
  const stale = records.filter(r => isStale(r)).sort((a, b) => (a.profile || '').localeCompare(b.profile || '') || a.sentOn!.localeCompare(b.sentOn!));
  if (!stale.length) return null;
  return (
    <div className="rounded-2xl border border-coral bg-white shadow-sm mb-4">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div>
          <h3 className="font-bold">{stale.length} request{stale.length > 1 ? 's' : ''} not accepted in {STALE_DAYS} days</h3>
          <p className="text-xs text-slate-500 mt-1">Withdraw them on <a className="text-moss underline" href="https://www.linkedin.com/mynetwork/invitation-manager/sent/" target="_blank" rel="noreferrer">LinkedIn’s sent invitations</a>, then mark them here.</p>
        </div>
        <button onClick={() => setOpen(!open)} className={button}>{open ? 'Hide' : 'Show'}</button>
      </div>
      {open && (
        <>
          <div className="max-h-96 overflow-y-auto">
            {stale.slice(0, limit).map(r => (
              <div key={r.id} className="flex flex-wrap items-center gap-4 border-t border-line px-5 py-3">
                <div className="flex-1 min-w-48"><div className="font-semibold text-sm">{r.name}</div><ProfileLine record={r} /></div>
                <div className="text-xs text-slate-500">{r.profile || ''} · sent {new Date(r.sentOn + 'T00:00').toLocaleDateString('en-US', { dateStyle: 'medium' })}</div>
                <div className="flex gap-2">
                  <button className="rounded-lg bg-moss text-white px-3 py-2 text-xs font-semibold" onClick={() => onMark([r], 'Withdrawn')}>Withdrawn</button>
                  <button className={button} onClick={() => onMark([r], 'Accepted')}>Accepted</button>
                </div>
              </div>
            ))}
            <ShowMore hidden={stale.length - limit} onClick={() => setLimit(limit + 100)} />
          </div>
          <div className="border-t border-line px-5 py-3">
            <button className={button} onClick={() => { if (window.confirm(`Mark all ${stale.length} as withdrawn? Do this only after withdrawing them on LinkedIn.`)) onMark(stale, 'Withdrawn'); }}>Mark all {stale.length} withdrawn</button>
          </div>
        </>
      )}
    </div>
  );
}
