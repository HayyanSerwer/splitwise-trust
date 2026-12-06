import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { route, httpError } from '@/lib/guard';
import { authBody, rateLimit, clientKey, createSession } from '@/lib/accounts';
import { digest, validPassword, validToken, hashPassword } from '@/lib/password.mjs';
import { sessionCookie } from '@/lib/session';
export const dynamic = 'force-dynamic';
export const POST = route(async (request) => {
  const { token, password } = await authBody(request);
  await rateLimit(`activate:${clientKey(request)}`, 30);
  if (!validToken(token)) throw httpError('This setup link is invalid or has expired', 400);
  const sql = db();
  if (password === undefined) {
    const [account] = await sql`select name, username from accounts where invite_hash = ${digest(token)} and invite_expires_at > now()`;
    if (!account) throw httpError('This setup link is invalid or has expired', 400);
    return NextResponse.json(account, { headers: { 'Cache-Control': 'no-store' } });
  }
  if (!validPassword(password)) throw httpError('Use at least 12 characters (at most 256 bytes)', 400);
  const hash = await hashPassword(password);
  // One update consumes the token, changes the credential, and invalidates every old session.
  const [account] = await sql`update accounts set password_hash = ${hash}, invite_hash = null,
    invite_expires_at = null, claimed_at = coalesce(claimed_at, now()), session_version = session_version + 1
    where invite_hash = ${digest(token)} and invite_expires_at > now() returning *`;
  if (!account) throw httpError('This setup link is invalid or has expired', 400);
  const res = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  res.cookies.set(sessionCookie(await createSession(account)));
  return res;
});
