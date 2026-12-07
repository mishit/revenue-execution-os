import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';

// The password is only accepted by /api/login, which limits attempts. Everything else needs the signed
// session it hands out. Signing uses a server key, so a session cannot be made by guessing the password.
const SESSION_DAYS = 90;
const digest = (value: string) => createHash('sha256').update(value).digest();
const serverKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
const sign = (expires: string) => createHmac('sha256', `${serverKey()}:${process.env.PRIVATE_ACCESS_TOKEN}`).update(expires).digest('base64url');
const configured = () => !!process.env.PRIVATE_ACCESS_TOKEN && !!serverKey();

export const passwordMatches = (given: string) => configured() && timingSafeEqual(digest(given), digest(process.env.PRIVATE_ACCESS_TOKEN!));

export function issueSession() {
  const expires = String(Date.now() + SESSION_DAYS * 86400000);
  return `${expires}.${sign(expires)}`;
}

/** Returns a 401 response unless the request carries a current session. */
export function denyUnlessPrivate(request: Request) {
  const [expires, signature] = (request.headers.get('x-private-access-token') || '').split('.');
  if (configured() && signature && Number(expires) > Date.now() && timingSafeEqual(digest(signature), digest(sign(expires)))) return null;
  return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
}
