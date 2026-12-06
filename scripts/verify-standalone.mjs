// Read-only ledger verification. A temporary owner session is always revoked.
import { readFile } from 'node:fs/promises';
import env from '@next/env';
import { neon } from '@neondatabase/serverless';
import { createHash, randomBytes, createCipheriv } from 'node:crypto';
import assert from 'node:assert/strict';
import { newToken, digest } from '../lib/password.mjs';
env.loadEnvConfig(process.cwd());
const base = process.argv[2];
if (!base) throw new Error('Usage: node scripts/verify-standalone.mjs <base-url>');
const report = JSON.parse(await readFile('.private/migration-report.json', 'utf8'));
const before = JSON.parse(await readFile(report.backup, 'utf8')).ledger;
const sql = neon(process.env.DATABASE_URL);
const [current] = await sql`select
  (select coalesce(json_agg(g order by id), '[]') from groups g) as groups,
  (select coalesce(json_agg(m order by group_id, discord_user_id), '[]') from group_members m) as members,
  (select coalesce(json_agg(e order by id), '[]') from expenses e) as expenses,
  (select coalesce(json_agg(s order by expense_id, discord_user_id), '[]') from expense_shares s) as shares,
  (select coalesce(json_agg(s order by id), '[]') from settlements s) as settlements`;
assert.deepEqual(current.groups, before.groups);
assert.deepEqual(current.expenses, before.expenses);
assert.deepEqual(current.shares, before.shares);
assert.deepEqual(current.settlements, before.settlements);
assert.deepEqual(current.members.map(m => [m.group_id,m.discord_user_id]), before.members.map(m => [m.group_id,m.discord_user_id]));
const [owner] = await sql`select a.* from accounts a join spaces s on s.owner_id = a.id where s.id = ${report.guildId}`;
const token = newToken();
const key = createHash('sha256').update(process.env.SESSION_SECRET).digest();
const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv);
const bytes = Buffer.concat([cipher.update(JSON.stringify({version:2,token})),cipher.final()]);
const cookie = 'hb_session=' + [iv,cipher.getAuthTag(),bytes].map(b=>b.toString('base64url')).join('.');
const get = async (path) => {
  const res = await fetch(base + path, { headers: { cookie } });
  assert.equal(res.status,200, `HTTP ${res.status} for ${path}`);
  return res.json();
};
try {
  await sql`insert into account_sessions (token_hash,account_id,session_version,expires_at) values
    (${digest(token)},${owner.id},${owner.session_version},now()+interval '10 minutes')`;
  const roster = await get(`/api/guilds/${report.guildId}/members`);
  assert.equal(roster.members.length, report.accounts);
  assert.ok(roster.members.every(m => !m.avatar || m.avatar.startsWith('/avatars/')));
  for (const member of roster.members) if (member.avatar) assert.equal((await fetch(base + member.avatar)).status,200);
  const overview = await get(`/api/guilds/${report.guildId}/overview`);
  const expected = new Map();
  const add = (id,n) => expected.set(id,(expected.get(id)||0)+Number(n));
  const groupIds = new Set(before.groups.filter(g=>g.guild_id===report.guildId).map(g=>String(g.id)));
  const activeExpenses = before.expenses.filter(e=>groupIds.has(String(e.group_id))&&!e.deleted_at);
  const expenseIds = new Set(activeExpenses.map(e=>String(e.id)));
  for (const e of activeExpenses) add(e.payer_id,e.amount_cents);
  for (const s of before.shares.filter(s=>expenseIds.has(String(s.expense_id)))) add(s.discord_user_id,-Number(s.amount_cents));
  for (const s of before.settlements.filter(s=>groupIds.has(String(s.group_id))&&!s.deleted_at)) {
    add(s.from_user_id,s.amount_cents);add(s.to_user_id,-Number(s.amount_cents));
  }
  for (const b of overview.balances) { assert.equal(b.net,expected.get(b.id)||0);expected.delete(b.id); }
  assert.ok([...expected.values()].every(n=>n===0));
  const groups = await get(`/api/groups?guildId=${report.guildId}`);
  const mine = new Set(before.members.filter(m=>m.discord_user_id===owner.id).map(m=>String(m.group_id)));
  const shown = before.groups.filter(g=>mine.has(String(g.id))&&!g.archived_at);
  assert.deepEqual(groups.groups.map(g=>String(g.id)).sort(),shown.map(g=>String(g.id)).sort());
  for (const g of groups.groups) await get(`/api/groups/${g.id}`);
  console.log(`Verified ${roster.members.length} profiles and local avatars; all ledger rows, membership IDs and derived balances unchanged; owner group APIs working.`);
} finally { await sql`delete from account_sessions where token_hash = ${digest(token)}`; }
