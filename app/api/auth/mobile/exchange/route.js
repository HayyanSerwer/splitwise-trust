import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { unseal, sessionCookie } from '@/lib/session';
import { consumeHandoff } from '@/lib/mobile-auth.mjs';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  const headers = { 'Cache-Control': 'no-store' };
  const body = await request.text();
  if (body.length > 1024) return new NextResponse('Invalid request', { status: 400, headers });
  const form = new URLSearchParams(body);
  if (form.getAll('code').length !== 1 || form.getAll('verifier').length !== 1) {
    return new NextResponse('Invalid request', { status: 400, headers });
  }
  const encrypted = await consumeHandoff(db(), form.get('code'), form.get('verifier'));
  const session = encrypted ? unseal(encrypted) : null;
  if (!session?.userId || !session.accessToken || session.expiresAt <= Date.now()) {
    return new NextResponse('Sign-in expired. Return to Hisaab and try again.', { status: 401, headers });
  }
  const response = NextResponse.redirect(new URL('/', request.url), { status: 303, headers });
  response.cookies.set(sessionCookie(session));
  return response;
}
