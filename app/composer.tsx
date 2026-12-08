'use client';
import { useState } from 'react';
import { nextStep, profilePath, type StageDetails } from './stages';

export type Template = { id: number; group: string; title: string; text: string; short?: string; long?: string; steps?: string[] };

type Person = StageDetails & { id: number; name: string; status: string };

const SAVED = 'saved';
const OPENER = 'opener';
const primary = 'rounded-lg bg-moss text-white px-4 py-2 text-sm font-semibold';

/** Templates by group, with the ones suited to this step first. */
export function grouped(library: Template[], step = '') {
  const groups = [...new Set(library.map(t => t.group))].map(group => {
    const list = library.filter(t => t.group === group);
    return { group, list, suggested: list.some(t => t.steps?.includes(step)) };
  });
  return groups.sort((a, b) => Number(b.suggested) - Number(a.suggested));
}

/** The text to send one person: the saved message for this step, or any template with the blanks to fill in. */
export default function Composer({ record, templates, library, onPick }: { record: Person; templates: Record<string, string>; library: Template[]; onPick: (title: string) => void }) {
  const step = nextStep(record)?.label || '';
  const first = record.name.split(' ')[0];
  const fill = (text: string) => text.replaceAll('[Name]', first).replaceAll('{name}', first);
  const saved = fill(templates[step] || '');
  const opener = record.opener || '';
  // The opener is the first thing to say; later steps start from the saved message.
  const start = opener && (!step || record.status === 'Accepted') ? OPENER : saved ? SAVED : '';
  const [choice, setChoice] = useState(start);
  const [text, setText] = useState(start === OPENER ? opener : start === SAVED ? saved : '');
  const [copied, setCopied] = useState(false);
  const template = library.find(t => String(t.id) === choice);
  const blanks = [...new Set(text.match(/\[[^\]\n]+\]/g) || [])];
  const path = profilePath(record.linkedinUrl);
  const copy = () => {
    if (blanks.length && !window.confirm(`Still to fill in: ${blanks.join(', ')}. Copy anyway?`)) return false;
    if (text) navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => undefined);
    return true;
  };

  return (
    <div className="mt-4">
      <select aria-label="Template" value={choice} className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm" onChange={event => {
        const value = event.target.value;
        const picked = library.find(t => String(t.id) === value);
        setChoice(value);
        setText(value === OPENER ? opener : value === SAVED ? saved : picked ? fill(picked.text) : '');
        onPick(picked?.title || '');
      }}>
        <option value="">{library.length ? 'Choose a template…' : 'No templates yet. Add them on the Messages page.'}</option>
        {opener && <option value={OPENER}>Their LinkedIn opener</option>}
        {saved && <option value={SAVED}>My saved message for this step</option>}
        {grouped(library, step).map(({ group, list, suggested }) => (
          <optgroup key={group} label={suggested ? `${group} (suggested now)` : group}>
            {list.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
          </optgroup>
        ))}
      </select>
      <textarea aria-label="Message" value={text} onChange={e => setText(e.target.value)} rows={8} placeholder="Choose a template, or write your message here." className="mt-3 w-full rounded-xl border border-line bg-[#f5f8f4] p-4 text-sm" />
      {blanks.length > 0 && <p className="mt-1 text-xs text-coral">Fill in before sending: {blanks.join(', ')}</p>}
      {(template?.short || template?.long) && (
        <details className="mt-2 text-xs text-slate-600">
          <summary className="cursor-pointer font-semibold text-moss">See examples (for reference, the details are made up)</summary>
          {template.short && <p className="mt-2 whitespace-pre-wrap"><b>Short</b><br />{template.short}</p>}
          {template.long && <p className="mt-2 whitespace-pre-wrap"><b>Long</b><br />{template.long}</p>}
        </details>
      )}
      <div className="mt-3 flex gap-2">
        <button className={`${primary} flex-1`} onClick={() => { if (copy() && path.startsWith('linkedin.com/')) window.open(`https://www.${path}`, '_blank', 'noopener'); }}>{text ? 'Copy message and open profile' : 'Open profile'}</button>
        {text && <button className="rounded-lg border border-line px-4 py-2 text-sm font-semibold" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>}
      </div>
    </div>
  );
}
