'use client';
import { MONTHLY_TARGET, type StageDetails } from './stages';

type Person = StageDetails & { status: string; value?: number };

const usd = (n: number) => '$' + Math.round(n).toLocaleString('en-US');

/** Cash collected this month against the target, and what it would take to close the gap. */
export default function MonthTarget({ collected, records }: { collected: number; records: Person[] }) {
  const now = new Date();
  const daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1;
  const left = Math.max(0, MONTHLY_TARGET - collected);
  const won = records.filter(r => r.status === 'Closed deal' && r.value);
  const average = won.length ? won.reduce((sum, r) => sum + r.value!, 0) / won.length : 0;
  const deals = average ? Math.ceil(left / average) : 0;
  const sent = records.filter(r => r.sentOn).length;
  return (
    <div className="rounded-2xl border border-line bg-white p-5 shadow-sm mb-5">
      <div className="flex justify-between items-baseline">
        <h2 className="font-bold text-lg">Monthly target</h2>
        <div className="text-sm"><b className="text-2xl">{usd(collected)}</b> of {usd(MONTHLY_TARGET)}</div>
      </div>
      <div className="h-2 bg-[#edf0ea] rounded-full mt-3"><div className="h-full bg-moss rounded-full" style={{ width: `${Math.min(100, collected / MONTHLY_TARGET * 100)}%` }} /></div>
      <p className="text-xs text-slate-500 mt-3">
        {left ? `${usd(left)} to go with ${daysLeft} day${daysLeft > 1 ? 's' : ''} left.` : 'Target reached this month.'}
        {left > 0 && deals > 0 && ` At your average deal of ${usd(average)}, that is ${deals} more deal${deals > 1 ? 's' : ''}.`}
        {/* Fewer than three deals says too little about how many sends it takes. */}
        {left > 0 && won.length >= 3 && ` At your results so far, roughly ${Math.ceil(deals * sent / won.length).toLocaleString('en-US')} sends.`}
      </p>
    </div>
  );
}
