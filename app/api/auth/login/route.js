import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { seal } from '@/lib/session';
import { LOGIN_TTL_MS, MOBILE_CLIENTS, MOBILE_COOKIE, validChallenge } from '@/lib/mobile-auth.mjs';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const clientId = process.env.DISCORD_CLIENT_ID;
  if (!clientId) return NextResponse.json({ error: 'DISCORD_CLIENT_ID is not set' }, { status: 500 });

  const url = new URL(request.url);
  const client = url.searchParams.get('mobile');
  const challenge = url.searchParams.get('challenge');
  if (client !== null && (!Object.hasOwn(MOBILE_CLIENTS, client) || !validChallenge(challenge))) {
    return NextResponse.json({ error: 'Invalid mobile sign-in request' }, { status: 400 });
  }

  const state = crypto.randomBytes(16).toString('base64url');
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(request),
    response_type: 'code',
    scope: 'identify guilds',
    state,
    prompt: 'none',
  });

  const res = NextResponse.redirect(`https://discord.com/oauth2/authorize?${params}`);
  // Guards the callback against forged codes from another origin.
  res.cookies.set('hb_state', state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 600,
  });
  res.headers.set('Cache-Control', 'no-store');
  if (client !== null) {
    res.cookies.set(MOBILE_COOKIE, seal({
      kind: 'mobile-login', client, challenge, state, expiresAt: Date.now() + LOGIN_TTL_MS,
    }), {
      httpOnly: true, secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax', path: '/', maxAge: LOGIN_TTL_MS / 1000,
    });
  } else {
    res.cookies.delete(MOBILE_COOKIE);
  }
  return res;
}

export function redirectUri(request) {
  return process.env.OAUTH_REDIRECT_URI ?? new URL('/api/auth/callback', request.url).toString();
}
