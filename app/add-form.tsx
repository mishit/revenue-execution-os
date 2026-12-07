'use client';

export type Field = { name: string; label: string; type?: 'text' | 'number' | 'date' | 'datetime-local' | 'textarea'; options?: string[]; value?: string; required?: boolean; pattern?: string; hint?: string; sets?: { field: string; to: Record<string, string> } };

import { useState } from 'react';

const inputClass = 'mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm';

export default function AddForm({ title, fields, onSave, onClose }: { title: string; fields: Field[]; onSave: (values: Record<string, string>) => string | void; onClose: () => void }) {
  const [error, setError] = useState('');
  return (
    <dialog ref={el => { if (el && !el.open) el.showModal(); }} onClose={onClose} aria-label={title} className="m-auto w-[min(420px,92vw)] rounded-2xl border border-line bg-white p-6 shadow-xl backdrop:bg-black/40">
      <form onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        setError(onSave(Object.fromEntries(fields.map(f => [f.name, String(data.get(f.name) ?? '').trim()]))) || '');
      }}>
        <h3 className="text-lg font-bold">{title}</h3>
        {fields.map(f => (
          <label key={f.name} className="mt-4 block text-sm text-slate-600">
            {f.label}
            {f.type === 'textarea'
              ? <textarea name={f.name} rows={9} defaultValue={f.value} required={f.required} placeholder={f.hint} className={inputClass} />
              : f.options
              ? <select name={f.name} defaultValue={f.value} className={inputClass} onChange={event => {
                  const target = f.sets && event.target.form?.elements.namedItem(f.sets.field);
                  if (f.sets && target instanceof HTMLSelectElement) target.value = f.sets.to[event.target.value];
                }}>{f.options.map(o => <option key={o}>{o}</option>)}</select>
              : <input name={f.name} type={f.type || 'text'} min={f.type === 'number' ? 1 : undefined} defaultValue={f.value} required={f.required} pattern={f.pattern ?? (f.required && f.type !== 'number' ? '.*\\S.*' : undefined)} title={f.hint} placeholder={f.hint} className={inputClass} />}
          </label>
        ))}
        {error && <p role="alert" className="mt-4 text-sm text-coral">{error}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-line px-3 py-2 text-sm font-semibold">Cancel</button>
          <button type="submit" className="rounded-lg bg-moss text-white px-3 py-2 text-sm font-semibold">Save</button>
        </div>
      </form>
    </dialog>
  );
}
