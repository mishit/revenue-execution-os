import { after, NextResponse } from 'next/server';
import { denyUnlessPrivate } from '@/lib/private-access';
import { getSupabaseServerClient } from '@/lib/supabase-server';
import { updateReminder } from '@/lib/telegram';

// The whole workspace is one row. `version` stops one device silently overwriting another.
const TABLE = 'workspace_state';
const ID = 'main';

function failure(error: { code?: string; message: string }) {
  const setup = error.code === '42P01' || error.code === 'PGRST205';
  return NextResponse.json({ ok: false, setup, error: error.message }, { status: setup ? 503 : 502 });
}

export async function GET(request: Request) {
  // Without a database (local use) the app keeps everything in the browser.
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return NextResponse.json({ ok: true, configured: false });
  const denied = denyUnlessPrivate(request);
  if (denied) return denied;
  try {
    const { data, error } = await getSupabaseServerClient().from(TABLE).select('data,version').eq('id', ID);
    if (error) return failure(error);
    return NextResponse.json({ ok: true, data: data?.[0]?.data ?? null, version: data?.[0]?.version ?? 0 });
  } catch (error) {
    return failure({ message: error instanceof Error ? error.message : 'Load failed' });
  }
}

export async function PUT(request: Request) {
  const denied = denyUnlessPrivate(request);
  if (denied) return denied;
  try {
    const body = await request.json() as { data?: unknown; version?: unknown };
    const version = body.version;
    if (!body.data || typeof body.data !== 'object' || Array.isArray(body.data) || typeof version !== 'number' || !Number.isInteger(version)) {
      return NextResponse.json({ ok: false, error: 'data and version are required' }, { status: 400 });
    }
    const table = getSupabaseServerClient().from(TABLE);
    const row = { data: body.data, version: version + 1, updated_at: new Date().toISOString() };
    const { data, error } = version === 0
      ? await table.insert({ id: ID, ...row }).select('version')
      : await table.update(row).eq('id', ID).eq('version', version).select('version');
    if (error && error.code !== '23505') return failure(error);
    if (!data?.length) return NextResponse.json({ ok: false, error: 'Changed elsewhere' }, { status: 409 });
    // Keep the Telegram message in step with what is still due, without slowing the save.
    after(() => updateReminder().catch(error => console.error('Telegram update failed', error)));
    return NextResponse.json({ ok: true, version: version + 1 });
  } catch (error) {
    return failure({ message: error instanceof Error ? error.message : 'Save failed' });
  }
}
