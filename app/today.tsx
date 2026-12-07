'use client';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import MonthTarget from './month-target';
import { CONNECTION, DAILY_TARGET, STALE_DAYS, isStale, DueList, OPEN_PROFILE, ProfileLine, daysFromToday, isFollowUp, isReply, nextStep, profiles, sendTypes, sentToday, type StageDetails } from './stages';

type TodayRecord = StageDetails & { id: number; name: string; title?: string; status: string };

const usd = (n: number) => '$' + n.toLocaleString('en-US');
const card = 'rounded-2xl border border-line bg-white p-5 shadow-sm';

export default function TodayView({ records, templates, pipelineValue, openDeals, cashThisMonth, cashTotal, onGo, onMove, onWork, onWrite }: { onWrite: (record: TodayRecord) => void; onWork: () => void; templates: Record<string, string>; records: TodayRecord[]; pipelineValue: number; openDeals: number; cashThisMonth: number; cashTotal: number; onGo: (page: string) => void; onMove: (record: TodayRecord, status: string, extra?: StageDetails) => void }) {
  const today = daysFromToday(0);
  const replies = records.filter(r => isReply(r.status) && nextStep(r)!.due <= today);
  const followUps = records.filter(isFollowUp);
  const overdue = followUps.filter(r => nextStep(r)!.due < today);
  const dueToday = followUps.filter(r => nextStep(r)!.due === today);
  const calls = records.filter(r => r.status === 'Call booked');
  const callsToday = calls.filter(r => r.callAt?.startsWith(today));
  const accepted = records.filter(r => r.status === 'Accepted');
  const stale = records.filter(r => isStale(r)).length;
  const waiting = records.some(r => { const step = nextStep(r); return step && step.due <= today; });

  const next = callsToday[0] ? { record: callsToday[0], title: `Prepare your call with ${callsToday[0].name}`, page: 'Calls' }
    : replies[0] ? { record: replies[0], title: `Reply to ${replies[0].name}`, page: 'Conversations' }
    : overdue[0] || dueToday[0] ? { record: overdue[0] || dueToday[0], title: `Follow up with ${(overdue[0] || dueToday[0]).name}`, page: 'Follow ups' }
    : accepted[0] ? { record: accepted[0], title: `Send a DM to ${accepted[0].name}`, page: 'Outreach' }
    : null;

  const week = Array.from({ length: 7 }, (_, i) => {
    const date = daysFromToday(i - 6);
    const sent = records.filter(r => r.sentOn === date);
    return {
      day: new Date(date + 'T00:00').toLocaleDateString('en-US', { weekday: 'short' }),
      open: sent.filter(r => r.outreachType === OPEN_PROFILE).length,
      requests: sent.filter(r => (r.outreachType || CONNECTION) === CONNECTION).length,
    };
  });

  const figures: [string, string, string][] = [
    ['Sent today', String(week[6].open + week[6].requests), `${week[6].open} open profile · ${week[6].requests} requests`],
    ['Pipeline value', usd(pipelineValue), `${openDeals} open deals`],
    ['Calls booked', String(calls.length), `${callsToday.length} today`],
    ['Cash this month', usd(cashThisMonth), 'From Revenue entries'],
    ['Replies needing action', String(replies.length), `${replies.filter(r => r.status === 'Positive reply').length} positive`],
    ['Overdue follow-ups', String(overdue.length), `${dueToday.length} due today`],
  ];

  return (
    <>
      {waiting && <button onClick={onWork} className="mb-3 rounded-lg bg-moss text-white px-4 py-2 text-sm font-semibold">Work through them one by one</button>}
      <DueList records={records} templates={templates} onMove={onMove} onWrite={onWrite} />
      {stale > 0 && <button onClick={() => onGo('Outreach')} className="mb-5 w-full rounded-2xl border border-coral bg-white px-5 py-3 text-left text-sm font-semibold">{stale} request{stale > 1 ? 's' : ''} not accepted in {STALE_DAYS} days. Withdraw them →</button>}
      <MonthTarget collected={cashThisMonth} records={records} />
      <div className="grid grid-cols-6 gap-3 mb-5">
        {figures.map(([label, value, note]) => (
          <div key={label} className="rounded-2xl border border-line bg-white p-4 shadow-sm">
            <div className="text-[11px] uppercase tracking-wide text-slate-500">{label}</div>
            <div className="text-2xl font-bold mt-2">{value}</div>
            <div className="text-xs mt-1 text-moss">{note}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-[1.35fr_1fr] gap-5">
        <div className={card}>
          <div className="text-xs uppercase tracking-[.18em] text-moss">Next best action</div>
          <h2 className="text-2xl font-bold mt-3">{next ? next.title : records.length ? 'Nothing waiting on you' : 'Add your first prospect'}</h2>
          {next ? <ProfileLine record={next.record} /> : <p className="text-sm text-slate-500 mt-1">{records.length ? 'Send today’s open profile messages and connection requests.' : 'Start with a connection request or an open profile message.'}</p>}
          <button onClick={() => onGo(next ? next.page : 'Outreach')} className="mt-5 rounded-lg bg-moss text-white px-3 py-2 text-xs font-semibold">Go to {next ? next.page : 'Outreach'}</button>
        </div>
        <div className={card}>
          <h2 className="font-bold text-lg">Today’s targets</h2>
          <p className="text-xs text-slate-500 mt-1">{DAILY_TARGET} a day per account</p>
          {sendTypes.map(([type, label]) => (
            <div key={type} className="mt-5">
              <div className="text-xs font-semibold uppercase tracking-wide text-moss">{label}</div>
              {profiles.map(profile => {
                const sent = sentToday(records, type, profile);
                return (
                  <div key={profile} className="mt-3">
                    <div className="flex justify-between text-sm"><span>{profile}</span><b>{sent} / {DAILY_TARGET}</b></div>
                    <div className="h-2 bg-[#edf0ea] rounded-full mt-2"><div className="h-full bg-moss rounded-full" style={{ width: `${Math.min(100, sent / DAILY_TARGET * 100)}%` }} /></div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-[1.35fr_1fr] gap-5 mt-5">
        <div className={card}>
          <h2 className="font-bold text-lg">Execution rhythm</h2>
          <p className="text-xs text-slate-500 mt-1">Sent in the last 7 days</p>
          <div className="h-56 mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={week}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e7ece7" />
                <XAxis dataKey="day" tickLine={false} axisLine={false} />
                <YAxis tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="open" fill="#245944" radius={[4, 4, 0, 0]} name="Open profile" />
                <Bar dataKey="requests" fill="#e8b84e" radius={[4, 4, 0, 0]} name="Connection requests" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className={card}>
          <h2 className="font-bold text-lg">Calls & revenue</h2>
          <div className="grid grid-cols-2 gap-3 mt-5">
            <div className="bg-[#f5f8f4] rounded-xl p-4"><div className="text-xs text-slate-500">Calls booked</div><div className="text-2xl font-bold mt-1">{calls.length}</div></div>
            <div className="bg-[#f5f8f4] rounded-xl p-4"><div className="text-xs text-slate-500">Collected, all time</div><div className="text-2xl font-bold mt-1">{usd(cashTotal)}</div></div>
          </div>
        </div>
      </div>
    </>
  );
}
