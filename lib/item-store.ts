import { toItems, type Item, type Workspace } from '@/app/items';
import { getSupabaseServerClient } from '@/lib/supabase-server';

export const TABLE = 'workspace_state';
export const PAGE = 1000; // Supabase returns at most this many rows per request

export type Row = { id: string; data: Item; updated_at: string };

export class StoreError extends Error {
  constructor(error: { code?: string; message: string }) {
    super(error.message);
    this.code = error.code;
  }
  code?: string;
}

const row = (key: string, value: Item | null) => ({ id: `item:${key}`, data: value ?? { _deleted: true }, version: 1, updated_at: new Date().toISOString() });

export async function saveItems(changes: [string, Item | null][], keepExisting = false) {
  const { error } = await getSupabaseServerClient().from(TABLE).upsert(changes.map(([key, value]) => row(key, value)), { ignoreDuplicates: keepExisting });
  if (error) throw new StoreError(error);
}

/** Moves the earlier all-in-one row into separate items, once. The old row is kept under another name. */
export async function splitOldRow() {
  const db = getSupabaseServerClient();
  const { data, error } = await db.from(TABLE).select('data').eq('id', 'main');
  if (error) throw new StoreError(error);
  if (!data.length) return;
  const items = Object.entries(toItems(data[0].data as Workspace));
  for (let i = 0; i < items.length; i += 500) await saveItems(items.slice(i, i + 500), true);
  const kept = await db.from(TABLE).upsert({ id: 'main_before_split', data: data[0].data, version: 1, updated_at: new Date().toISOString() });
  if (kept.error) throw new StoreError(kept.error);
  const removed = await db.from(TABLE).delete().eq('id', 'main');
  if (removed.error) throw new StoreError(removed.error);
}
