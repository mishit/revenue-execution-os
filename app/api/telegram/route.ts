import { NextResponse } from 'next/server';
import { denyUnlessPrivate } from '@/lib/private-access';
import { connect, disconnect, getConfig, sendWeekly, updateReminder } from '@/lib/telegram';

export const maxDuration = 60;

const fail = (error: unknown) => NextResponse.json({ ok: false, error: error instanceof Error ? error.message : 'Telegram request failed' }, { status: 400 });

export async function GET(request: Request) {
  const denied = denyUnlessPrivate(request);
  if (denied) return denied;
  try {
    const config = await getConfig();
    return NextResponse.json({ ok: true, name: config?.name ?? null });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request) {
  const denied = denyUnlessPrivate(request);
  if (denied) return denied;
  try {
    const body = await request.json() as { action?: string; token?: string };
    if (body.action === 'connect') return NextResponse.json({ ok: true, name: await connect(String(body.token || '').trim()) });
    if (body.action === 'send') return NextResponse.json({ ok: true, ...await updateReminder(true) });
    if (body.action === 'weekly') return NextResponse.json({ ok: true, ...await sendWeekly() });
    if (body.action === 'disconnect') {
      await disconnect();
      return NextResponse.json({ ok: true });
    }
    return fail(new Error('Unknown action'));
  } catch (error) {
    return fail(error);
  }
}
