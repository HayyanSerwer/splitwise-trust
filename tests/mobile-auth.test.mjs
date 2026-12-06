import test from 'node:test';
import assert from 'node:assert/strict';
import {
  challengeFor, validChallenge, validVerifier, mobileContext, returnLink,
  issueHandoff, consumeHandoff, LOGIN_TTL_MS,
} from '../lib/mobile-auth.mjs';

const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const challenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

test('PKCE matches RFC 7636 and rejects malformed proofs', () => {
  assert.equal(challengeFor(verifier), challenge);
  assert.ok(validChallenge(challenge));
  assert.ok(validVerifier(verifier));
  for (const bad of [null, '', 'short', 'a'.repeat(129), '<script>']) assert.equal(validVerifier(bad), false);
  assert.equal(validChallenge('a'.repeat(44)), false);
});

test('mobile context is bound to the OAuth state, expiry, client, and challenge', () => {
  const now = 1000000;
  const context = { kind: 'mobile-login', state: 'state', client: 'android-preview', challenge, expiresAt: now + 1000 };
  assert.deepEqual(mobileContext(context, 'state', now), context);
  for (const change of [
    { state: 'other' }, { kind: 'session' }, { client: 'constructor' },
    { client: 'evil' }, { challenge: 'bad' }, { expiresAt: now },
    { expiresAt: now + LOGIN_TTL_MS + 1 }, { expiresAt: null },
  ]) assert.equal(mobileContext({ ...context, ...change }, 'state', now), null);
});

test('return links only target the correct preview or release package', () => {
  assert.match(returnLink('android-preview', challenge), /scheme=app\.hisaab\.android\.debug;package=app\.hisaab\.android\.debug;end$/);
  assert.match(returnLink('android', null), /error=signin#Intent;scheme=app\.hisaab\.android;package=app\.hisaab\.android;end$/);
  assert.throws(() => returnLink('evil', challenge));
  assert.throws(() => returnLink('constructor', challenge));
  assert.throws(() => returnLink('android', 'code&injection=1'));
});

test('invalid exchange input never reaches the database', async () => {
  const sql = () => { throw new Error('must not query'); };
  assert.equal(await consumeHandoff(sql, 'bad', verifier), null);
  assert.equal(await consumeHandoff(sql, challenge, 'bad'), null);
});

// Opt in against the configured database. These tests use dummy encrypted
// payloads only; they never create a user session or change account data.
test('database handoffs reject wrong proofs, expired codes and concurrent replay', {
  skip: process.env.MOBILE_AUTH_DATABASE_TEST !== '1',
}, async () => {
  const { default: env } = await import('@next/env');
  const { neon } = await import('@neondatabase/serverless');
  env.loadEnvConfig(process.cwd());
  const sql = neon(process.env.DATABASE_URL);
  const code = await issueHandoff(sql, { challenge }, 'test-payload-not-a-session');
  const expiredCode = await issueHandoff(sql, { challenge }, 'test-expired-not-a-session');
  try {
    const stored = await sql`select code_hash from mobile_auth_handoffs where code_hash = ${challengeFor(code)}`;
    assert.equal(stored.length, 1);
    assert.notEqual(stored[0].code_hash, code);
    assert.equal(await consumeHandoff(sql, code, 'a'.repeat(43)), null);
    const results = await Promise.all([
      consumeHandoff(sql, code, verifier), consumeHandoff(sql, code, verifier),
    ]);
    assert.deepEqual(results.sort(), ['test-payload-not-a-session', null].sort());
    await sql`update mobile_auth_handoffs set expires_at = now() - interval '1 second' where code_hash = ${challengeFor(expiredCode)}`;
    assert.equal(await consumeHandoff(sql, expiredCode, verifier), null);
  } finally {
    await sql`delete from mobile_auth_handoffs where code_hash in (${challengeFor(code)}, ${challengeFor(expiredCode)})`;
  }
});
