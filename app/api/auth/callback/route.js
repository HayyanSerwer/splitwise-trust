import { NextResponse } from 'next/server';
import { seal, unseal, sessionCookie, tokenFields } from '@/lib/session';
import { db } from '@/lib/db';
import { MOBILE_COOKIE, mobileContext, issueHandoff } from '@/lib/mobile-auth.mjs';
import { mobileReturn } from '@/lib/mobile-return';
import { redirectUri } from '../login/route';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const expected = request.cookies.get('hb_state')?.value;

  if (!state || state !== expected) {
    return NextResponse.redirect(new URL('/?error=state', url));
  }
  const rawMobile = request.cookies.get(MOBILE_COOKIE)?.value;
  const mobile = rawMobile ? mobileContext(unseal(rawMobile), state) : null;
  if (rawMobile && !mobile) return NextResponse.redirect(new URL('/?error=state', url));

  const finish = (res) => {
    res.cookies.delete('hb_state');
    res.cookies.delete(MOBILE_COOKIE);
    res.headers.set('Cache-Control', 'no-store');
    return res;
  };
  const failure = (reason) => finish(mobile
    ? mobileReturn(mobile.client)
    : NextResponse.redirect(new URL(`/?error=${reason}`, url)));
  if (url.searchParams.get('error')) return failure('denied');
  if (!code) return failure('state');

  const body = new URLSearchParams({
    client_id: process.env.DISCORD_CLIENT_ID,
    client_secret: process.env.DISCORD_CLIENT_SECRET,
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri(request),
  });

  const tokenRes = await fetch('https://discord.com/api/v10/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  }).catch(() => null);

  if (!tokenRes?.ok) {
    console.error('token exchange failed', tokenRes?.status ?? 'network');
    return failure('token');
  }

  const token = await tokenRes.json();
  const meRes = await fetch('https://discord.com/api/v10/users/@me', {
    headers: { Authorization: `Bearer ${token.access_token}` },
  }).catch(() => null);
  if (!meRes?.ok) return failure('profile');
  const me = await meRes.json();
  if (!me.id) return failure('profile');

  const session = {
    ...tokenFields(token),
    userId: me.id,
    name: me.global_name || me.username,
  };
  let res;
  if (mobile) {
    try {
      const returnCode = await issueHandoff(db(), mobile, seal(session));
      res = mobileReturn(mobile.client, returnCode);
    } catch {
      console.error('mobile sign-in handoff failed');
      return failure('handoff');
    }
  } else {
    res = NextResponse.redirect(new URL('/', url));
  }
  res.cookies.set(sessionCookie(session));
  return finish(res);
}
