import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { route, httpError } from '@/lib/guard';
import { authBody, rateLimit, clientKey, createSession } from '@/lib/accounts';
import { verifyPassword } from '@/lib/password.mjs';
import { sessionCookie } from '@/lib/session';
export const dynamic = 'force-dynamic';
export const POST = route(async (request) => {
  const body = await authBody(request);
  const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
  await rateLimit(`signin-ip:${clientKey(request)}`, 40);
  await rateLimit(`signin-user:${username}`);
  const [account] = await db()`select * from accounts where username = ${username}`;
  if (!await verifyPassword(body.password, account?.password_hash)) throw httpError('Incorrect username or password', 401);
  const res = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  res.cookies.set(sessionCookie(await createSession(account)));
  return res;
});
