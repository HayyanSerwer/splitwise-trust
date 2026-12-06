import crypto from 'node:crypto';

export const MOBILE_COOKIE = 'hb_mobile_login';
export const LOGIN_TTL_MS = 10 * 60 * 1000;
export const HANDOFF_TTL_SECONDS = 120;
export const MOBILE_CLIENTS = Object.freeze({
  android: 'app.hisaab.android',
  'android-preview': 'app.hisaab.android.debug',
});

export function validChallenge(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
}

export function validVerifier(value) {
  return typeof value === 'string' && /^[A-Za-z0-9._~-]{43,128}$/.test(value);
}

export function challengeFor(verifier) {
  return crypto.createHash('sha256').update(verifier).digest('base64url');
}

export function mobileContext(value, state, now = Date.now()) {
  if (!value || value.kind !== 'mobile-login' || value.state !== state
      || !Object.hasOwn(MOBILE_CLIENTS, value.client) || !validChallenge(value.challenge)
      || !Number.isFinite(value.expiresAt) || value.expiresAt <= now
      || value.expiresAt > now + LOGIN_TTL_MS) return null;
  return value;
}

// Store only the hash of the return code, and an encrypted session. Prune
// expired handoffs whenever a new one is issued.
export async function issueHandoff(sql, context, encryptedSession) {
  const code = crypto.randomBytes(32).toString('base64url');
  const hash = challengeFor(code);
  await sql`delete from mobile_auth_handoffs where expires_at <= now()`;
  await sql`
    insert into mobile_auth_handoffs (code_hash, challenge, encrypted_session, expires_at)
    values (${hash}, ${context.challenge}, ${encryptedSession},
            now() + ${HANDOFF_TTL_SECONDS} * interval '1 second')
  `;
  return code;
}

export async function consumeHandoff(sql, code, verifier) {
  if (!validChallenge(code) || !validVerifier(verifier)) return null;
  const rows = await sql`
    delete from mobile_auth_handoffs
    where code_hash = ${challengeFor(code)} and challenge = ${challengeFor(verifier)}
      and expires_at > now()
    returning encrypted_session
  `;
  // DELETE ... RETURNING is atomic: a code cannot be redeemed twice, even
  // across different serverless instances. A wrong verifier doesn't consume it.
  return rows[0]?.encrypted_session ?? null;
}

export function returnLink(client, code) {
  if (!Object.hasOwn(MOBILE_CLIENTS, client)) throw new Error('Invalid mobile client');
  if (code !== null && !validChallenge(code)) throw new Error('Invalid return code');
  const appId = MOBILE_CLIENTS[client];
  const query = code === null ? 'error=signin' : `code=${code}`;
  return `intent://auth/callback?${query}#Intent;scheme=${appId};package=${appId};end`;
}
