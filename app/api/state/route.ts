import { after, NextResponse } from 'next/server';
import { PAGE, StoreError, TABLE, saveItems, splitOldRow, type Row } from '@/lib/item-store';
import { denyUnlessPrivate } from '@/lib/private-access';
import { getSupabaseServerClient } from '@/lib/supabase-server';
import { updateReminder } from '@/lib/telegram';
import type { Item } from '@/app/items';

function failure(error: unknown) {
  const code = error instanceof StoreError ? error.code : undefined;
  const setup = code === '42P01' || code === 'PGRST205';
  return NextResponse.json({ ok: false, setup, error: error instanceof Error ? error.message : 'Request failed' }, { status: setup ? 503 : 502 });
}

/** Items changed since `since`, a page at a time. Ordered by id so a save made meanwhile cannot make a page skip one. */
export async function GET(request: Request) {
  // Without a database (local use) the app keeps everything in the browser.
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return NextResponse.json({ ok: true, configured: false });
  const denied = denyUnlessPrivate(request);
  if (denied) return denied;
  try {
    const params = new URL(request.url).searchParams;
    const since = Date.parse(params.get('since') || '');
    const offset = Math.max(0, Number(params.get('offset')) || 0);
    if (!offset) await splitOldRow();
    const readAt = new Date().toISOString();
    let query = getSupabaseServerClient().from(TABLE).select('id,data,updated_at').like('id', 'item:%');
    // Look back a minute so a save that was still being written last time is not missed.
    if (since) query = query.gte('updated_at', new Date(since - 60000).toISOString());
    const { data, error } = await query.order('id').range(offset, offset + PAGE - 1);
    if (error) throw new StoreError(error);
    const rows = data as Row[];
    return NextResponse.json({
      ok: true,
      items: rows.map(r => [r.id.slice('item:'.length), r.data._deleted ? null : r.data]),
      cursor: readAt,
      more: rows.length === PAGE,
    });
  } catch (error) {
    return failure(error);
  }
}

const isChange = (change: unknown): change is [string, Item | null] => Array.isArray(change) && change.length === 2
  && typeof change[0] === 'string' && /^[pmctl]:.{1,200}$/.test(change[0])
  && (change[1] === null || (typeof change[1] === 'object' && !Array.isArray(change[1])));

export async function PUT(request: Request) {
  const denied = denyUnlessPrivate(request);
  if (denied) return denied;
  try {
    const { changes } = await request.json() as { changes?: unknown };
    if (!Array.isArray(changes) || !changes.length || changes.length > PAGE || !changes.every(isChange)) {
      return NextResponse.json({ ok: false, error: 'changes are required' }, { status: 400 });
    }
    await saveItems(changes);
    // Keep the Telegram message in step with what is still due, without slowing the save.
    after(() => updateReminder().catch(error => console.error('Telegram update failed', error)));
    return NextResponse.json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
