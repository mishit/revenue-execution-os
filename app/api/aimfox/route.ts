import { NextResponse } from 'next/server';
import { connect, disconnect, getKey, report } from '@/lib/aimfox';
import { denyUnlessPrivate } from '@/lib/private-access';

export const maxDuration = 60;

const fail = (error: unknown) => NextResponse.json({ ok: false, error: error instanceof Error ? error.message : 'Aimfox request failed' }, { status: 400 });

export async function GET(request: Request) {
  const denied = denyUnlessPrivate(request);
  if (denied) return denied;
  try {
    const key = await getKey();
    return NextResponse.json({ ok: true, connected: !!key, report: key ? await report(key) : null });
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
