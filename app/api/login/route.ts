import { createHash, randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { issueSession, passwordMatches } from '@/lib/private-access';
import { getSupabaseServerClient } from '@/lib/supabase-server';

const MAX_ATTEMPTS = 3;
const MAX_ATTEMPTS_FROM_EVERYONE = 30; // slows guessing spread across many addresses
const MINUTES = 15;
const TABLE = 'workspace_state';

const locked = () => NextResponse.json({ ok: false, error: `Too many wrong attempts. Try again in ${MINUTES} minutes.` }, { status: 429 });

export async function POST(request: Request) {
  try {
    const { password } = await request.json() as { password?: string };
    const address = request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for')?.split(',')[0] || 'unknown';
    const mine = `try:${createHash('sha256').update(address).digest('hex').slice(0, 16)}:`;
    const db = getSupabaseServerClient();
    const since = new Date(Date.now() - MINUTES * 60000).toISOString();
    const count = async (prefix: string) => {
      const { data, error } = await db.from(TABLE).select('id').like('id', `${prefix}%`).gt('updated_at', since);
      if (error) throw new Error(error.message);
      return data.length;
    };

    await db.from(TABLE).delete().like('id', 'try:%').lt('updated_at', since);
    if (await count(mine) >= MAX_ATTEMPTS || await count('try:') >= MAX_ATTEMPTS_FROM_EVERYONE) return locked();

    // Record the attempt before checking it, so many guesses sent at once cannot all slip through.
    const { error } = await db.from(TABLE).insert({ id: mine + randomUUID(), data: {}, version: 1, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
    const attempts = await count(mine);
    if (attempts > MAX_ATTEMPTS) return locked();

    if (passwordMatches(String(password || ''))) {
      await db.from(TABLE).delete().like('id', `${mine}%`);
      return NextResponse.json({ ok: true, session: issueSession() });
    }
    const left = MAX_ATTEMPTS - attempts;
    if (left <= 0) return locked();
    return NextResponse.json({ ok: false, error: `Wrong password. ${left} attempt${left > 1 ? 's' : ''} left.` }, { status: 401 });
  } catch (error) {
    console.error('Sign-in failed', error);
    return NextResponse.json({ ok: false, error: 'Could not sign in right now. Try again.' }, { status: 502 });
  }
}
