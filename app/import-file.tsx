'use client';
import { useState } from 'react';
import { fields, guessMapping, readFile, toPeople, type Mapping, type Person, type Sheet } from './spreadsheet';
import { CONNECTION, OPEN_PROFILE, daysFromToday, profilePath, profiles } from './stages';

const input = 'mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm';

/** Upload a spreadsheet, say which column is which, check the result, then add everyone. */
export default function ImportFile({ saved, onImport, onClose }: { saved: { linkedinUrl?: string }[]; onImport: (people: Person[]) => void; onClose: () => void }) {
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [sheet, setSheet] = useState(0);
  const [mapping, setMapping] = useState<Mapping>({});
  const [defaults, setDefaults] = useState({ outreachType: CONNECTION, profile: profiles[0], sentOn: daysFromToday(0) });
  const [error, setError] = useState('');

  const data = sheets[sheet]?.data || [];
  const headings = (data[0] || []).map((h, i) => String(h ?? '').trim() || `Column ${i + 1}`);
  const { people, noLink, defaulted } = toPeople(data.slice(1), mapping, defaults);
  const known = new Set(saved.map(r => profilePath(r.linkedinUrl)));
  const fresh = people.filter(p => !known.has(p.linkedinUrl) && known.add(p.linkedinUrl));
  const duplicates = people.length - fresh.length;

  const show = (list: Sheet[], index: number) => {
    setSheet(index);
    setMapping(guessMapping((list[index].data[0] || []).map(h => String(h ?? '')), list[index].data));
  };
  const open = async (file: File) => {
    setError('');
    setSheets([]);
    try {
      const list = await readFile(file);
      if (!list.length) return setError('That file has no rows under a header row.');
      setSheets(list);
      show(list, 0);
    } catch (problem) {
      setError(problem instanceof Error && problem.message.startsWith('Choose') ? problem.message : 'That file could not be read. Try saving it again as .xlsx or .csv.');
    }
  };

  return (
    <dialog ref={el => { if (el && !el.open) el.showModal(); }} onClose={onClose} aria-label="Import file" className="m-auto w-[min(680px,94vw)] rounded-2xl border border-line bg-white p-6 shadow-xl backdrop:bg-black/40">
      <h3 className="text-lg font-bold">Import file</h3>
      <p className="mt-1 text-sm text-slate-600">Everyone in the file is added as <b>sent</b>. You can change the account or outreach type on each person afterwards. The first row must be the column headings.</p>
      <input type="file" aria-label="Excel or CSV file" accept=".xlsx,.csv,.tsv" className={input} onChange={event => { const file = event.target.files?.[0]; if (file) open(file); }} />
      {error && <p role="alert" className="mt-3 text-sm text-coral">{error}</p>}

      {sheets.length > 1 && (
        <label className="mt-4 block text-sm text-slate-600">Sheet
          <select name="sheet" value={sheet} onChange={e => show(sheets, Number(e.target.value))} className={input}>{sheets.map((s, i) => <option key={s.sheet} value={i}>{s.sheet}</option>)}</select>
        </label>
      )}

      {data.length > 0 && (
        <>
          <h4 className="mt-5 text-sm font-semibold">Which column is which?</h4>
          <div className="grid grid-cols-3 gap-3 mt-1">
            {fields.map(field => (
              <label key={field.key} className="text-xs text-slate-600">{field.label}{field.key === 'link' && ' (needed)'}
                <select name={field.key} value={mapping[field.key] ?? ''} className={input} onChange={e => setMapping({ ...mapping, [field.key]: e.target.value === '' ? undefined : Number(e.target.value) })}>
                  <option value="">Not in file</option>
                  {headings.map((h, i) => <option key={i} value={i}>{h}</option>)}
                </select>
              </label>
            ))}
          </div>

          <h4 className="mt-5 text-sm font-semibold">For anything the file does not say</h4>
          <div className="grid grid-cols-3 gap-3 mt-1">
            <label className="text-xs text-slate-600">Outreach type<select name="defaultType" value={defaults.outreachType} onChange={e => setDefaults({ ...defaults, outreachType: e.target.value })} className={input}><option>{CONNECTION}</option><option>{OPEN_PROFILE}</option></select></label>
            <label className="text-xs text-slate-600">Sent from<select name="defaultProfile" value={defaults.profile} onChange={e => setDefaults({ ...defaults, profile: e.target.value })} className={input}>{profiles.map(p => <option key={p}>{p}</option>)}</select></label>
            <label className="text-xs text-slate-600">Date sent<input name="defaultDate" type="date" max={daysFromToday(0)} value={defaults.sentOn} onChange={e => setDefaults({ ...defaults, sentOn: e.target.value || daysFromToday(0) })} className={input} /></label>
          </div>

          <div className="mt-5 text-sm">
            <p><b className="text-moss">{fresh.length} to add</b>{duplicates > 0 && ` · ${duplicates} already saved or repeated`}{noLink > 0 && ` · ${noLink} without a LinkedIn profile link`}</p>
            {defaulted > 0 && <p className="mt-1 text-xs text-coral">{defaulted} row(s) have a type, account, date or status I could not read, so the choice above is used for that part.</p>}
          </div>
          {fresh.length > 0 && (
            <div className="mt-3 overflow-x-auto rounded-xl border border-line">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-500"><tr>{['Name', 'Profile', 'Account', 'Date sent', 'Status', 'Note'].map(h => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
                <tbody>
                  {fresh.slice(0, 5).map(p => (
                    <tr key={p.linkedinUrl} className="border-t border-line">
                      {[p.name, p.linkedinUrl.replace('linkedin.com', ''), p.profile.replace(' LinkedIn', ''), p.sentOn, p.status, p.notes || ''].map((value, i) => <td key={i} className="px-3 py-2 align-top">{value}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
              {fresh.length > 5 && <div className="border-t border-line px-3 py-2 text-xs text-slate-500">First 5 of {fresh.length} shown.</div>}
            </div>
          )}
        </>
      )}

      <div className="mt-6 flex justify-end gap-2">
        <button onClick={onClose} className="rounded-lg border border-line px-3 py-2 text-sm font-semibold">Cancel</button>
        <button disabled={!fresh.length} onClick={() => onImport(fresh)} className="rounded-lg bg-moss text-white px-3 py-2 text-sm font-semibold disabled:opacity-50">Import {fresh.length || ''}</button>
      </div>
    </dialog>
  );
}
