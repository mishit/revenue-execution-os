import { NextResponse } from 'next/server';
import { updateReminder } from '@/lib/telegram';

// Called once a day by Vercel Cron (see vercel.json), which sends CRON_SECRET.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    return NextResponse.json({ ok: true, ...await updateReminder(true) });
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : 'Reminder failed' }, { status: 500 });
  }
}
