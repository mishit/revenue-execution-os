'use client';
import { daysFromToday } from './stages';
import type { SyncMode } from './sync';

type Item = Record<string, unknown>;
export type BackupData = { prospects: Item[]; campaigns: Item[]; money: Item[]; edits: Record<string, Item>; hidden: number[] };

const isObject = (value: unknown): value is Item => !!value && typeof value === 'object' && !Array.isArray(value);
const listOf = (value: unknown, texts: string[], numbers: string[]) => Array.isArray(value) && value.every(item => isObject(item) && texts.every(key => typeof item[key] === 'string') && numbers.every(key => typeof item[key] === 'number'));

function isBackup(value: unknown): value is BackupData {
  return isObject(value)
    && listOf(value.prospects, ['name', 'status'], ['id'])
    && listOf(value.campaigns, ['name'], ['price'])
    && listOf(value.money, ['client', 'kind'], ['id', 'amount'])
    && isObject(value.edits) && Object.values(value.edits).every(isObject)
    && Array.isArray(value.hidden)
    && (value.library === undefined || listOf(value.library, ['title', 'group', 'text'], ['id']))
    && (value.templates === undefined || (isObject(value.templates) && Object.values(value.templates).every(t => typeof t === 'string')));
}

export default function Backup<T>({ data, mode, onLock, onRestore, onMessage }: { mode: SyncMode; onLock: () => void; data: T; onRestore: (data: T) => void; onMessage: (message: string) => void }) {
  const download = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    link.download = `revenue-os-backup-${daysFromToday(0)}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const restore = async (file: File) => {
    let parsed: unknown;
    try { parsed = JSON.parse(await file.text()); } catch { parsed = null; }
    if (!isBackup(parsed)) return onMessage('That file is not a Revenue OS backup. Nothing was changed.');
    if (!window.confirm(`Replace everything saved in the app with this backup (${parsed.prospects.length} prospects, ${parsed.money.length} revenue entries)?`)) return;
    onRestore(parsed as T);
  };

  return (
    <div className="rounded-2xl border border-line bg-white p-5 shadow-sm max-w-xl">
      <h3 className="font-bold">Backup and restore</h3>
      <p className="text-sm text-slate-500 mt-2">{mode === 'local' || mode === 'setup' ? 'Your entries are saved in this browser only. Download a backup regularly and keep the file somewhere safe.' : 'Your entries are saved to Supabase. A backup file is an extra copy you control.'}</p>
      <div className="mt-5 flex flex-wrap gap-3 items-center">
        <button onClick={download} className="rounded-lg bg-moss text-white px-3 py-2 text-sm font-semibold">Download backup</button>
        <label className="rounded-lg border border-line px-3 py-2 text-sm font-semibold cursor-pointer">
          Restore from file
          <input type="file" accept="application/json,.json" className="sr-only" onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) restore(file);
          }} />
        </label>
        {mode !== 'local' && <button onClick={onLock} className="rounded-lg border border-line px-3 py-2 text-sm font-semibold">Lock app</button>}
      </div>
    </div>
  );
}
