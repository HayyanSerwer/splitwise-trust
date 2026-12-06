import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword, validPassword, newToken, digest } from '../lib/password.mjs';
import { randomUUID, createCipheriv, createHash, randomBytes } from 'node:crypto';
import env from '@next/env';
import { neon } from '@neondatabase/serverless';

test('password hashing is salted and rejects wrong and missing credentials', async () => {
  const password = 'a long test passphrase';
  const first = await hashPassword(password), second = await hashPassword(password);
  assert.notEqual(first, second);
  assert.equal(await verifyPassword(password, first), true);
  assert.equal(await verifyPassword('incorrect password', first), false);
  assert.equal(await verifyPassword(password, null), false);
  assert.equal(validPassword('a'), true);
  assert.equal(validPassword('1234'), true);
  assert.equal(validPassword(''), false);
  assert.equal(validPassword('x'.repeat(257)), false);
});

test('standalone account lifecycle and authorization over HTTP', { skip: !process.env.HISAAB_TEST_URL }, async () => {
  env.loadEnvConfig(process.cwd());
  const sql = neon(process.env.DATABASE_URL);
  const base = process.env.HISAAB_TEST_URL;
  const id = `test-${randomUUID()}`, memberId = `${id}-member`, space = `${id}-space`;
  const token = newToken(), expired = newToken();
  const password = '1234';
  const call = (path, body, cookie, extraHeaders = {}) => fetch(base + path, {
    method: body === undefined ? 'GET' : 'POST', redirect: 'manual',
    headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(cookie ? { cookie } : {}), ...extraHeaders },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const cookie = (r) => r.headers.get('set-cookie')?.split(';')[0];
  let groupId;
  try {
    await sql.transaction([
      sql`insert into spaces (id,name,owner_id) values (${space}, 'Test fixture', ${id})`,
      sql`insert into accounts (id,space_id,name,username,invite_hash,invite_expires_at) values
        (${id},${space},'Test owner',${id},${digest(token)},now()+interval '1 hour'),
        (${memberId},${space},'Test member',${memberId},${digest(expired)},now()-interval '1 minute')`,
    ]);
    assert.equal((await call('/api/guilds')).status, 401);
    assert.equal((await call(`/api/guilds/1424856937224474638/members`)).status, 401);
    assert.equal((await call('/api/auth/activate', { token: expired, password })).status, 400);
    assert.equal((await call('/api/auth/activate', { token, password: '' })).status, 400);
    assert.equal((await call('/api/auth/activate', { token }, null, { origin: 'https://evil.example' })).status, 403);
    assert.equal((await call('/api/auth/activate', { token })).status, 200);
    const claims = await Promise.all([call('/api/auth/activate', { token, password }), call('/api/auth/activate', { token, password })]);
    assert.deepEqual(claims.map(r => r.status).sort(), [200,400]);
    const ownerCookie = cookie(claims.find(r => r.status === 200));
    assert.ok(ownerCookie);
    assert.equal((await call('/api/guilds', undefined, ownerCookie)).status, 200);
    assert.equal((await call('/api/guilds/1424856937224474638/members', undefined, ownerCookie)).status, 403);
    assert.equal((await call('/api/auth/signin', { username: id, password: 'wrong password' })).status, 401);
    const login = await call('/api/auth/signin', { username: id.toUpperCase(), password });
    assert.equal(login.status, 200);
    const loginCookie = cookie(login);
    const invite = await call('/api/accounts/invite', { userId: memberId }, ownerCookie);
    assert.equal(invite.status, 200);
    const memberToken = (await invite.json()).path.split('#')[1];
    const member = await call('/api/auth/activate', { token: memberToken, password });
    assert.equal(member.status, 200);
    const memberCookie = cookie(member);
    assert.equal((await call('/api/accounts/invite', undefined, memberCookie)).status, 403);
    assert.equal((await call('/api/accounts/invite', { userId: id }, memberCookie)).status, 403);
    const created = await call('/api/groups', { guildId: space, name: 'Two friends', memberIds: [memberId] }, ownerCookie);
    assert.equal(created.status, 201);
    const createdId = (await created.json()).id;
    assert.equal((await call(`/api/groups/${createdId}`, undefined, memberCookie)).status, 200);
    assert.equal((await call('/api/groups', { guildId: space, name: 'Only self', memberIds: [id] }, ownerCookie)).status, 400);
    const direct = await call('/api/direct', { guildId: space, userId: memberId }, ownerCookie);
    assert.equal(direct.status, 201);
    const directId = (await direct.json()).id;
    const reopened = await call('/api/direct', { guildId: space, userId: id }, memberCookie);
    assert.equal((await reopened.json()).id, directId);
    const [g] = await sql`insert into groups (guild_id, name, created_by) values (${space}, 'Private test group', ${id}) returning id`;
    groupId = g.id;
    await sql`insert into group_members (group_id,discord_user_id,display_name) values (${groupId},${id},'Test owner')`;
    assert.equal((await call(`/api/groups/${groupId}`, undefined, ownerCookie)).status, 200);
    assert.equal((await call(`/api/groups/${groupId}`, undefined, memberCookie)).status, 403);
    const reset = await call('/api/accounts/invite', { userId: memberId }, ownerCookie);
    const resetToken = (await reset.json()).path.split('#')[1];
    assert.equal((await call('/api/auth/activate', { token: resetToken, password: password + ' new' })).status, 200);
    assert.equal((await call('/api/guilds', undefined, memberCookie)).status, 401);
    await call('/api/auth/logout', {}, loginCookie);
    assert.equal((await call('/api/guilds', undefined, loginCookie)).status, 401);
    assert.equal((await call('/api/guilds', undefined, ownerCookie)).status, 200);
    // Authentic old cookies must not bypass setup or become permanent credentials.
    const iv = randomBytes(12), key = createHash('sha256').update(process.env.SESSION_SECRET).digest();
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const bytes = Buffer.concat([cipher.update(JSON.stringify({ userId: id, accessToken: 'old', expiresAt: Date.now()+86400000 })), cipher.final()]);
    const legacy = [iv,cipher.getAuthTag(),bytes].map(b => b.toString('base64url')).join('.');
    assert.equal((await call('/api/guilds', undefined, `hb_session=${legacy}`)).status, 401);
    for (let i=0;i<10;i++) await call('/api/auth/signin', { username: `${id}-unknown`, password });
    assert.equal((await call('/api/auth/signin', { username: `${id}-unknown`, password })).status, 429);
  } finally {
    await sql`delete from groups where guild_id = ${space}`;
    await sql`delete from accounts where space_id = ${space}`;
    await sql`delete from spaces where id = ${space}`;
    for (const username of [id,`${id}-unknown`]) await sql`delete from auth_attempts where key = ${digest(`signin-user:${username}`)}`;
    // Local tests share a fallback IP; never clear production rate limits.
    if (new URL(base).hostname === '127.0.0.1') for (const scope of ['signin-ip:local','activate:local']) {
      await sql`delete from auth_attempts where key = ${digest(scope)}`;
    }
  }
});
