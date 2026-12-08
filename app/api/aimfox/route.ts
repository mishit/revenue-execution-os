import { NextResponse } from 'next/server';
import { connect, disconnect, getKey, report, syncPeople, trend } from '@/lib/aimfox';
import { denyUnlessPrivate } from '@/lib/private-access';

export const maxDuration = 60;

const fail = (error: unknown) => NextResponse.json({ ok: false, error: error instanceof Error ? error.message : 'Aimfox request failed' }, { status: 400 });

export async function GET(request: Request) {
  const denied = denyUnlessPrivate(request);
  if (denied) return denied;
  try {
    const key = await getKey();
    const params = new URL(request.url).searchParams;
    if (key && params.has('days')) {
      const days = [30, 90, 180, 365].find(d => d === Number(params.get('days'))) || 30;
      const campaign = params.get('campaign') || '';
      if (campaign && !/^[0-9a-f-]{1,64}$/i.test(campaign)) return fail(new Error('Unknown campaign'));
      return NextResponse.json({ ok: true, connected: true, trend: await trend(key, campaign, days) });
    }
    if (!key) return NextResponse.json({ ok: true, connected: false, report: null });
    const result = await report(key);
    // The numbers still show if adding people to the reminders fails.
    const synced = await syncPeople().catch(error => { console.error('Aimfox sync failed', error); return null; });
    return NextResponse.json({ ok: true, connected: true, report: result, synced });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request) {
  const denied = denyUnlessPrivate(request);
  if (denied) return denied;
  try {
    const body = await request.json() as { action?: string; key?: string };
    if (body.action === 'connect') await connect(String(body.key || '').trim());
    else if (body.action === 'disconnect') await disconnect();
    else return fail(new Error('Unknown action'));
    return NextResponse.json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}
