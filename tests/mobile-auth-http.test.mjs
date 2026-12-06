import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import env from '@next/env';
import { neon } from '@neondatabase/serverless';
import { issueHandoff, challengeFor } from '../lib/mobile-auth.mjs';

env.loadEnvConfig(process.cwd());
const base = process.env.MOBILE_AUTH_TEST_URL;
const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const challenge = challengeFor(verifier);
const request = (path, options = {}) => fetch(new URL(path, base), { redirect: 'manual', ...options });
const cookieHeader = (response) => response.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');

test('browser login binds its return to state and handles cancellation', { skip: !base }, async () => {
  const invalid = await request('/api/auth/login?mobile=evil&challenge=' + challenge);
  assert.equal(invalid.status, 400);
  const login = await request('/api/auth/login?mobile=android-preview&challenge=' + challenge);
  assert.equal(login.status, 307);
  assert.equal(login.headers.get('cache-control'), 'no-store');
  const authorize = new URL(login.headers.get('location'));
  assert.equal(authorize.hostname, 'discord.com');
  const state = authorize.searchParams.get('state');
  const headers = { cookie: cookieHeader(login) };
  assert.match(headers.cookie, /hb_mobile_login=/);
  const forged = await request('/api/auth/callback?error=access_denied&state=forged', { headers });
  assert.equal(forged.status, 307);
  assert.match(forged.headers.get('location'), /error=state/);
  const denied = await request('/api/auth/callback?error=access_denied&state=' + state, { headers });
  assert.equal(denied.status, 200);
  assert.equal(denied.headers.get('cache-control'), 'no-store');
  assert.equal(denied.headers.get('referrer-policy'), 'no-referrer');
  assert.match(denied.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.match(await denied.text(), /intent:\/\/auth\/callback\?error=signin#Intent;scheme=app\.hisaab\.android\.debug;package=app\.hisaab\.android\.debug;end/);
  assert.match(cookieHeader(denied), /hb_state=;/);
});

test('ordinary web sign-in retains its existing callback behavior', { skip: !base }, async () => {
  const login = await request('/api/auth/login');
  assert.equal(login.status, 307);
  const state = new URL(login.headers.get('location')).searchParams.get('state');
  const denied = await request('/api/auth/callback?error=access_denied&state=' + state, {
    headers: { cookie: cookieHeader(login) },
  });
  assert.equal(denied.status, 307);
  assert.match(denied.headers.get('location'), /error=denied/);
});

test('native exchange sets a secure HttpOnly cookie only for the correct proof, once', { skip: !base }, async () => {
  const sql = neon(process.env.DATABASE_URL);
  // A deliberately invalid Discord identity, never sent to any protected API.
  const fixture = {
    userId: 'mobile-handoff-test-not-a-user', accessToken: 'not-a-discord-token',
    expiresAt: Date.now() + 600000,
  };
  const key = crypto.createHash('sha256').update(process.env.SESSION_SECRET).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(fixture)), cipher.final()]);
  const encrypted = [iv, cipher.getAuthTag(), body].map((p) => p.toString('base64url')).join('.');
  const code = await issueHandoff(sql, { challenge }, encrypted);
  const exchange = (proof) => request('/api/auth/mobile/exchange', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, verifier: proof }),
  });
  try {
    assert.equal((await exchange('a'.repeat(43))).status, 401);
    const success = await exchange(verifier);
    assert.equal(success.status, 303);
    assert.equal(new URL(success.headers.get('location')).pathname, '/');
    assert.equal(success.headers.get('cache-control'), 'no-store');
    const cookie = success.headers.getSetCookie().find((c) => c.startsWith('hb_session='));
    assert.ok(cookie);
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /Secure/i);
    assert.match(cookie, /SameSite=lax/i);
    assert.equal((await exchange(verifier)).status, 401);
  } finally {
    await sql`delete from mobile_auth_handoffs where code_hash = ${challengeFor(code)}`;
  }
});
