import { cookies } from 'next/headers';
import crypto from 'node:crypto';
import { db } from '@/lib/db';
import { digest, validToken } from '@/lib/password.mjs';

const COOKIE = 'hb_session';
const MAX_AGE = 60 * 60 * 24 * 90;

function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('SESSION_SECRET must be set to at least 32 characters');
  }
  return crypto.createHash('sha256').update(secret).digest();
}

export function seal(data) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((b) => b.toString('base64url')).join('.');
}

export function unseal(token) {
  try {
    const [iv, tag, body] = token.split('.').map((p) => Buffer.from(p, 'base64url'));
    const decipher = crypto.createDecipheriv('aes-256-gcm', key(), iv);
    decipher.setAuthTag(tag);
    const json = Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
    return JSON.parse(json);
  } catch {
    return null;
  }
}

// Discord cookies are deliberately not accepted as standalone account credentials.
export async function getSession() {
  const jar = await cookies();
  const session = unseal(jar.get(COOKIE)?.value ?? '');
  if (session?.version !== 2 || !validToken(session.token)) return null;
  const [account] = await db()`select a.id, a.name, a.space_id from accounts a
    join account_sessions s on s.account_id = a.id
    where s.token_hash = ${digest(session.token)} and s.expires_at > now()
      and s.session_version = a.session_version`;
  return account ? { userId: account.id, name: account.name, spaceId: account.space_id } : null;
}

export async function revokeSession() {
  const jar = await cookies();
  const session = unseal(jar.get(COOKIE)?.value ?? '');
  if (session?.version === 2 && validToken(session.token)) {
    await db()`delete from account_sessions where token_hash = ${digest(session.token)}`;
  }
}

export function sessionCookie(session) {
  return {
    name: COOKIE,
    value: seal(session),
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE,
  };
}

export const CLEAR_COOKIE = { name: COOKIE, value: '', path: '/', maxAge: 0 };
