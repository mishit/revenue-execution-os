'use client';
import { useState } from 'react';
import { CONNECTION, OPEN_PROFILE, daysFromToday, profilePath, profiles } from './stages';

export type BulkEntry = { people: { name: string; linkedinUrl: string; notes?: string }[]; unreadable: number; outreachType: string; profile: string; sentOn: string };

const LINK = /(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/[^\s,;|<>"']+/gi;

/** "linkedin.com/in/priya-shah-4b2a91" reads as "Priya Shah". */
export function nameFromPath(path: string) {
  let slug = path.split('/in/')[1]?.split('/')[0] || path;
  try { slug = decodeURIComponent(slug); } catch { /* keep as typed */ }
  const words = slug.split(/[-_]+/).filter(Boolean);
  while (words.length > 1 && /\d/.test(words[words.length - 1])) words.pop();
  return words.map(w => w[0].toUpperCase() + w.slice(1)).join(' ') || slug;
}

const trim = (text: string) => text.replace(/^[\s,;|:-]+|[\s,;|:-]+$/g, '');

/** One person per link. On a line with a single link, text before it is the name and text after it a note. */
export function readLinks(text: string) {
  const people: BulkEntry['people'] = [];
  let unreadable = 0;
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const links = line.match(LINK);
    if (!links) { unreadable += 1; continue; }
    const [before, after] = links.length === 1 ? line.split(links[0]).map(trim) : ['', ''];
    // A copied link can end in "/" or "?utm=...", which is not part of any note.
    const notes = after.replace(/^[/?#]\S*/, '');
    for (const link of links) {
      const linkedinUrl = profilePath(link);
      const name = /\p{L}/u.test(before) && before.length <= 60 && !before.includes('/') ? before : nameFromPath(linkedinUrl);
      people.push({ linkedinUrl, name, ...(trim(notes) ? { notes: trim(notes).slice(0, 300) } : {}) });
    }
  }
  return { people, unreadable };
}

const input = 'mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm';

export default function BulkAdd({ onSave, onClose }: { onSave: (entry: BulkEntry) => string | void; onClose: () => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const found = readLinks(text);
  return (
    <dialog ref={el => { if (el && !el.open) el.showModal(); }} onClose={onClose} aria-label="Bulk add" className="m-auto w-[min(560px,92vw)] rounded-2xl border border-line bg-white p-6 shadow-xl backdrop:bg-black/40">
      <form onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        setError(onSave({ ...found, outreachType: String(data.get('outreachType')), profile: String(data.get('profile')), sentOn: String(data.get('sentOn')) }) || '');
      }}>
        <h3 className="text-lg font-bold">Bulk add</h3>
        <label className="mt-4 block text-sm text-slate-600">
          One person per line: name, LinkedIn link, note. Name and note are optional.
          <textarea value={text} onChange={e => setText(e.target.value)} rows={10} required placeholder={'https://www.linkedin.com/in/first-person\nPriya Shah, https://www.linkedin.com/in/second-person, Founder of a dental clinic'} className={input} />
        </label>
        <p className="mt-1 text-xs text-slate-500">{found.people.length} link{found.people.length === 1 ? '' : 's'} found{found.unreadable ? ` · ${found.unreadable} line(s) without a profile link` : ''}</p>
        <div className="grid grid-cols-3 gap-3 mt-4">
          <label className="text-sm text-slate-600">Outreach type<select name="outreachType" className={input}><option>{CONNECTION}</option><option>{OPEN_PROFILE}</option></select></label>
          <label className="text-sm text-slate-600">Sent from<select name="profile" className={input}>{profiles.map(p => <option key={p}>{p}</option>)}</select></label>
          <label className="text-sm text-slate-600">Date sent<input name="sentOn" type="date" required defaultValue={daysFromToday(0)} className={input} /></label>
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-coral">{error}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-line px-3 py-2 text-sm font-semibold">Cancel</button>
          <button type="submit" disabled={!found.people.length} className="rounded-lg bg-moss text-white px-3 py-2 text-sm font-semibold disabled:opacity-50">Add {found.people.length || ''}</button>
        </div>
      </form>
    </dialog>
  );
}
