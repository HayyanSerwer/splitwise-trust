import { db } from '@/lib/db';
import { digest, newToken } from '@/lib/password.mjs';

export async function assertMembership(spaceId, session) {
  const [space] = await db()`select s.* from spaces s join accounts a on a.space_id = s.id
    where s.id = ${spaceId} and a.id = ${session.userId}`;
  if (!space) throw Object.assign(new Error('You do not have access to this space'), { status: 403 });
  return space;
}
export async function fetchAllMembers(spaceId) {
  return db()`select id, name, username, avatar from accounts where space_id = ${spaceId} order by name, username`;
}
export async function createSession(account) {
  const token = newToken();
  await db()`insert into account_sessions (token_hash, account_id, session_version, expires_at)
    values (${digest(token)}, ${account.id}, ${account.session_version}, now() + interval '90 days')`;
  return { version: 2, token };
}

// Persistent, atomic throttling works across Vercel instances. Keys contain no raw IPs/usernames.
export async function rateLimit(key, limit = 10) {
  const [row] = await db()`insert into auth_attempts (key, count, expires_at)
    values (${digest(key)}, 1, now() + interval '15 minutes')
    on conflict (key) do update set
      count = case when auth_attempts.expires_at <= now() then 1 else auth_attempts.count + 1 end,
      expires_at = case when auth_attempts.expires_at <= now() then now() + interval '15 minutes' else auth_attempts.expires_at end
    returning count`;
  if (row.count > limit) throw Object.assign(new Error('Too many attempts. Try again in 15 minutes.'), { status: 429 });
}
export async function authBody(request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
    throw Object.assign(new Error('Invalid request origin'), { status: 403 });
  }
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    throw Object.assign(new Error('Expected JSON'), { status: 415 });
  }
  const body = await request.text();
  if (body.length > 4096) throw Object.assign(new Error('Request too large'), { status: 413 });
  try { return JSON.parse(body); }
  catch { throw Object.assign(new Error('Invalid JSON'), { status: 400 }); }
}
export function clientKey(request) {
  // Vercel replaces this header with the actual client IP; local fallback is intentionally shared.
  return request.headers.get('x-vercel-forwarded-for') || 'local';
}
