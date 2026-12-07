'use client';
import { useState } from 'react';
import { readLinks } from './bulk-add';
import { profilePath, type StageDetails } from './stages';

type Person = StageDetails & { id: number; name: string; status: string };

const before = ['Connection Request Sent', 'Accepted', 'Initial DM sent', 'Follow-up 1', 'Follow-up 2', 'Follow-up 3', 'Not now', 'Withdrawn'];

/** What can be marked in one go, and who each mark can apply to. */
const marks: Record<string, { status: string; from: string[] }> = {
  Accepted: { status: 'Accepted', from: ['Connection Request Sent', 'Withdrawn'] },
  Replied: { status: 'In conversation', from: before },
  Withdrawn: { status: 'Withdrawn', from: ['Connection Request Sent'] },
};

const person = (url: string) => profilePath(url).split('/').slice(0, 3).join('/');

/** Matches pasted links, or full names one per line, against saved people. */
function match<T extends Person>(text: string, records: T[], from: string[]) {
  const links = new Map(records.filter(r => r.linkedinUrl).map(r => [person(r.linkedinUrl!), r]));
  const names = new Map<string, T[]>();
  for (const r of records) names.set(r.name.toLowerCase(), [...(names.get(r.name.toLowerCase()) || []), r]);
  const ready = new Set<T>();
  let already = 0;
  const unknown: string[] = [];
  const take = (r: T) => { if (from.includes(r.status)) ready.add(r); else already += 1; };
  for (const line of text.split('\n').map(l => l.trim()).filter(Boolean)) {
    const found = readLinks(line).people;
    if (found.length) {
      for (const p of found) {
        const r = links.get(person(p.linkedinUrl));
        if (r) take(r); else unknown.push(p.name);
      }
      continue;
    }
    const same = names.get(line.toLowerCase()) || [];
    const eligible = same.filter(r => from.includes(r.status));
    if (eligible.length === 1) ready.add(eligible[0]);
    else if (eligible.length > 1) unknown.push(`${line} (more than one, paste the link)`);
    else if (same.length) already += 1;
    else unknown.push(line);
  }
  return { ready: [...ready], already, unknown };
}

/** A section copied from a LinkedIn page carries the profile links behind the names. */
function linksInPage(html: string) {
  const anchors = [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('a[href]')];
  const paths = anchors.map(a => a.getAttribute('href')!).map(href => person(href.startsWith('/in/') ? `linkedin.com${href}` : href));
  return [...new Set(paths.filter(p => p.startsWith('linkedin.com/in/')))];
}

const input = 'mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm';

export default function BulkUpdate<T extends Person>({ records, onSave, onClose }: { records: T[]; onSave: (people: T[], status: string) => void; onClose: () => void }) {
  const [mark, setMark] = useState('Accepted');
  const [text, setText] = useState('');
  const { ready, already, unknown } = match(text, records, marks[mark].from);
  return (
    <dialog ref={el => { if (el && !el.open) el.showModal(); }} onClose={onClose} aria-label="Bulk update" className="m-auto w-[min(560px,92vw)] rounded-2xl border border-line bg-white p-6 shadow-xl backdrop:bg-black/40">
      <form onSubmit={event => { event.preventDefault(); onSave(ready, marks[mark].status); }}>
        <h3 className="text-lg font-bold">Bulk update</h3>
        <label className="mt-4 block text-sm text-slate-600">Mark as<select value={mark} onChange={e => setMark(e.target.value)} className={input}>{Object.keys(marks).map(m => <option key={m}>{m}</option>)}</select></label>
        <label className="mt-4 block text-sm text-slate-600">
          Profile links or full names, one per line. You can also copy a list on LinkedIn and paste it here.
          <textarea value={text} onChange={e => setText(e.target.value)} rows={8} required className={input} onPaste={event => {
            const paths = linksInPage(event.clipboardData.getData('text/html'));
            if (!paths.length || readLinks(event.clipboardData.getData('text/plain')).people.length) return;
            event.preventDefault();
            setText(current => [current.trim(), ...paths].filter(Boolean).join('\n'));
          }} />
        </label>
        {text.trim() && (
          <div className="mt-3 text-xs text-slate-600 max-h-32 overflow-y-auto">
            <p><b className="text-moss">{ready.length} to mark {mark.toLowerCase()}</b>{ready.length > 0 && `: ${ready.map(r => r.name).join(', ')}`}</p>
            {already > 0 && <p className="mt-1">{already} already past this step, left as they are.</p>}
            {unknown.length > 0 && <p className="mt-1 text-coral">{unknown.length} not in your list: {unknown.slice(0, 20).join(', ')}{unknown.length > 20 ? '…' : ''}</p>}
          </div>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-line px-3 py-2 text-sm font-semibold">Cancel</button>
          <button type="submit" disabled={!ready.length} className="rounded-lg bg-moss text-white px-3 py-2 text-sm font-semibold disabled:opacity-50">Mark {ready.length || ''}</button>
        </div>
      </form>
    </dialog>
  );
}
