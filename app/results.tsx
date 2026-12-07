'use client';
import { useState } from 'react';
import { CONNECTION, OPEN_PROFILE, daysFromToday, isReply, profiles, type StageDetails } from './stages';

type Sent = StageDetails & { status: string };

/** How far a status is along: 0 sent, 1 accepted, 2 replied, 3 call, 4 closed. */
function rank(status: string, open: boolean) {
  if (status === 'Closed deal') return 4;
  if (['Call booked', 'Call attended', 'No show', 'Proposal sent'].includes(status)) return 3;
  if (isReply(status) || status === 'Declined service') return 2;
  if (status === 'Accepted') return 1;
  if (status === 'Initial DM sent' || status.startsWith('Follow-up')) return open ? 0 : 1;
  return 0;
}

/** The furthest anyone got, including statuses they have since left. */
const reached = (r: Sent) => Math.max(...[r.status, ...Object.keys(r.history || {})].map(s => rank(s, r.outreachType === OPEN_PROFILE)));

const periods: [string, number | null][] = [['Last 7 days', 6], ['Last 30 days', 29], ['All time', null]];

export default function Results({ records }: { records: Sent[] }) {
  const [days, setDays] = useState<number | null>(29);
  const from = days === null ? '' : daysFromToday(-days);
  const sent = records.filter(r => r.sentOn && r.sentOn >= from && r.sentOn <= daysFromToday(0));
  const rows = [
    ...profiles.flatMap(profile => [CONNECTION, OPEN_PROFILE].map(type => ({
      label: `${profile.replace(' LinkedIn', '')} · ${type}`,
      type,
      people: sent.filter(r => r.profile === profile && (r.outreachType || CONNECTION) === type),
    }))),
    { label: 'Total', type: '', people: sent },
  ];
  const cell = (count: number, of: number) => <><b>{count}</b>{of > 0 && <span className="text-slate-500 text-xs"> · {Math.round(count / of * 100)}%</span>}</>;

  return (
    <>
      <div className="flex gap-2 mb-4">
        {periods.map(([label, value]) => <button key={label} onClick={() => setDays(value)} className={`rounded-lg border border-line px-3 py-2 text-xs font-semibold ${days === value ? 'bg-moss text-white' : 'bg-white'}`}>{label}</button>)}
      </div>
      <div className="rounded-2xl border border-line bg-white shadow-sm overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-[11px] uppercase tracking-wide text-slate-500">
            <tr>{['Account and type', 'Sent', 'Accepted', 'Replied', 'Call booked', 'Closed'].map(h => <th key={h} className="px-5 py-3 font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map(row => {
              const at = (level: number) => row.people.filter(r => reached(r) >= level).length;
              const connections = row.people.filter(r => r.outreachType !== OPEN_PROFILE);
              return (
                <tr key={row.label} className={`border-t border-line ${row.label === 'Total' ? 'font-semibold bg-[#f5f8f4]' : ''}`}>
                  <td className="px-5 py-4">{row.label}</td>
                  <td className="px-5 py-4"><b>{row.people.length}</b></td>
                  <td className="px-5 py-4">{row.type === OPEN_PROFILE ? '—' : cell(connections.filter(r => reached(r) >= 1).length, connections.length)}</td>
                  <td className="px-5 py-4">{cell(at(2), row.people.length)}</td>
                  <td className="px-5 py-4">{cell(at(3), row.people.length)}</td>
                  <td className="px-5 py-4">{cell(at(4), row.people.length)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500 mt-3">Counts people by the date you sent to them. Percentages are out of those sent; Accepted is out of connection requests only.</p>
    </>
  );
}
