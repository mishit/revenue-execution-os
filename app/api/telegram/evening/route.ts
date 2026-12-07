import { NextResponse } from 'next/server';
import { sendNudge, sendWeekly } from '@/lib/telegram';

export const maxDuration = 60;

// Called each evening by Vercel Cron (see vercel.json), which sends CRON_SECRET.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  const sunday = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', weekday: 'short' }).format(new Date()) === 'Sun';
  // One failing must not stop the other.
  const results = await Promise.allSettled([sendNudge(), ...(sunday ? [sendWeekly()] : [])]);
  const failed = results.flatMap(r => r.status === 'rejected' ? [String(r.reason?.message || r.reason)] : []);
  return NextResponse.json({ ok: !failed.length, weekly: sunday, errors: failed }, { status: failed.length ? 500 : 200 });
}
