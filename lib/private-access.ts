import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';

const digest = (value: string) => createHash('sha256').update(value).digest();

/** Returns a 401 response unless the request carries PRIVATE_ACCESS_TOKEN. With no token configured, nobody gets in. */
export function denyUnlessPrivate(request: Request) {
  const expected = process.env.PRIVATE_ACCESS_TOKEN;
  const given = request.headers.get('x-private-access-token');
  if (expected && given && timingSafeEqual(digest(given), digest(expected))) return null;
  return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
}
