import { NextResponse } from 'next/server';
import { syncPeople } from '@/lib/aimfox';
import { updateReminder } from '@/lib/telegram';

export const maxDuration = 60;

// Called once a day by Vercel Cron (see vercel.json), which sends CRON_SECRET.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    // Bring in new accepts and replies first, so the list includes them.
    await syncPeople().catch(error => console.error('Aimfox sync failed', error));
    return NextResponse.json({ ok: true, ...await updateReminder(true) });
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : 'Reminder failed' }, { status: 500 });
  }
}
