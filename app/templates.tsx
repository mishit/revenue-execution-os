'use client';
import { CopyButton } from './stages';

/** The keys match the reminder's next step, so each reminder can offer the right message. */
const slots: [string, string][] = [
  ['Open profile message', 'Open profile message'],
  ['Send first message', 'First message after they accept'],
  ['Follow-up 1', 'Follow-up 1'],
  ['Follow-up 2', 'Follow-up 2'],
  ['Follow-up 3', 'Follow-up 3'],
];

export default function Templates({ templates, onSave }: { templates: Record<string, string>; onSave: (templates: Record<string, string>) => void }) {
  return (
    // The key refreshes the boxes when saved messages arrive from another device.
    <form key={JSON.stringify(templates)} className="max-w-2xl space-y-4" onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      onSave(Object.fromEntries(slots.map(([key]) => [key, String(data.get(key) || '').trim()])));
    }}>
      {slots.map(([key, label]) => (
        <div key={key} className="rounded-2xl border border-line bg-white p-5 shadow-sm">
          <div className="flex justify-between items-center">
            <label htmlFor={key} className="font-semibold text-sm">{label}</label>
            {templates[key] && <CopyButton text={templates[key]} />}
          </div>
          <textarea id={key} name={key} rows={4} defaultValue={templates[key] || ''} placeholder="Hi {name}, …" className="mt-3 w-full rounded-lg border border-line px-3 py-2 text-sm" />
        </div>
      ))}
      <p className="text-xs text-slate-500">Write {'{name}'} where the person’s first name should go.</p>
      <button type="submit" className="rounded-lg bg-moss text-white px-3 py-2 text-sm font-semibold">Save messages</button>
    </form>
  );
}
