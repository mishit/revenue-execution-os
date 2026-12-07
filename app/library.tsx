'use client';
import { useState } from 'react';
import AddForm from './add-form';
import { grouped, type Template } from './composer';

const button = 'rounded-lg border border-line px-3 py-2 text-xs font-semibold';

/** The templates you can pick from when writing to someone. */
export default function Library({ library, onSave }: { library: Template[]; onSave: (library: Template[], message: string) => void }) {
  const [editing, setEditing] = useState<Template | 'new' | null>(null);
  const current = editing && editing !== 'new' ? editing : null;
  return (
    <div className="max-w-2xl mt-8">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-bold">Templates ({library.length})</h3>
        <button onClick={() => setEditing('new')} className={button}>Add template</button>
      </div>
      <p className="text-xs text-slate-500 mt-1">Use Write message beside a person to pick one. Words in [square brackets] are blanks you fill in.</p>
      {grouped(library).map(({ group, list }) => (
        <div key={group} className="mt-5">
          <div className="text-xs font-semibold uppercase tracking-wide text-moss">{group}</div>
          {list.map(t => (
            <details key={t.id} className="mt-2 rounded-xl border border-line bg-white p-4">
              <summary className="cursor-pointer text-sm font-semibold">{t.title}</summary>
              <p className="mt-3 text-sm whitespace-pre-wrap">{t.text}</p>
              {t.short && <p className="mt-3 text-xs text-slate-600 whitespace-pre-wrap"><b>Short example</b><br />{t.short}</p>}
              {t.long && <p className="mt-3 text-xs text-slate-600 whitespace-pre-wrap"><b>Long example</b><br />{t.long}</p>}
              <div className="mt-3 flex gap-2">
                <button onClick={() => setEditing(t)} className={button}>Edit</button>
                <button onClick={() => { if (window.confirm(`Delete the template “${t.title}”?`)) onSave(library.filter(x => x.id !== t.id), 'Template deleted.'); }} className={`${button} text-coral`}>Delete</button>
              </div>
            </details>
          ))}
        </div>
      ))}
      {editing && (
        <AddForm title={current ? 'Edit template' : 'Add template'} onClose={() => setEditing(null)}
          fields={[{ name: 'title', label: 'Title', value: current?.title, required: true }, { name: 'group', label: 'Group', value: current?.group, required: true }, { name: 'text', label: 'Message', type: 'textarea', value: current?.text, required: true, hint: 'Hey [Name], …' }]}
          onSave={values => {
            const next = { ...current, id: current?.id ?? Date.now(), title: values.title, group: values.group, text: values.text };
            onSave(current ? library.map(t => t.id === current.id ? next : t) : [...library, next], 'Template saved.');
            setEditing(null);
          }} />
      )}
    </div>
  );
}
