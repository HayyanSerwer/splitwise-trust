import { readFile, writeFile, mkdir, chmod } from 'node:fs/promises';
import env from '@next/env';
import { neon } from '@neondatabase/serverless';
import { createHash } from 'node:crypto';
import { newToken, digest } from '../lib/password.mjs';
env.loadEnvConfig(process.cwd());
const sql = neon(process.env.DATABASE_URL);
const guildId = '1424856937224474638';
const api = async (path) => {
  const res = await fetch(`https://discord.com/api/v10${path}`, { headers: { Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}` } });
  if (!res.ok) throw new Error(`Discord import failed: ${res.status}`);
  return res.json();
};
async function snapshot() {
  const [data] = await sql`select
    (select coalesce(json_agg(g order by id), '[]') from groups g) as groups,
    (select coalesce(json_agg(m order by group_id, discord_user_id), '[]') from group_members m) as members,
    (select coalesce(json_agg(e order by id), '[]') from expenses e) as expenses,
    (select coalesce(json_agg(s order by expense_id, discord_user_id), '[]') from expense_shares s) as shares,
    (select coalesce(json_agg(s order by id), '[]') from settlements s) as settlements`;
  return data;
}
function financialDigest(data) {
  const rows = { ...data, members: data.members.map(({ group_id, discord_user_id }) => ({ group_id, discord_user_id })) };
  return createHash('sha256').update(JSON.stringify(rows)).digest('hex');
}
const guild = await api(`/guilds/${guildId}`);
if (guild.name !== 'pepepopo') throw new Error('Unexpected space');
let rawMembers = [], after = '0';
for (;;) {
  const page = await api(`/guilds/${guildId}/members?limit=1000&after=${after}`);
  rawMembers.push(...page);
  if (page.length < 1000) break;
  after = page.at(-1).user.id;
}
const before = await snapshot();
const accounts = new Map(rawMembers.filter(m => !m.user.bot).map(m => {
  const u = m.user;
  const avatar = m.avatar
    ? `https://cdn.discordapp.com/guilds/${guildId}/users/${u.id}/avatars/${m.avatar}.${m.avatar.startsWith('a_') ? 'gif' : 'png'}?size=128`
    : u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.${u.avatar.startsWith('a_') ? 'gif' : 'png'}?size=128`
    : `https://cdn.discordapp.com/embed/avatars/${(BigInt(u.id) >> 22n) % 6n}.png`;
  return [u.id, { id: u.id, name: m.nick || u.global_name || u.username, username: u.username.toLowerCase(), avatar }];
}));
const groupIds = new Set(before.groups.filter(g => g.guild_id === guildId).map(g => String(g.id)));
const historicalMembers = before.members.filter(m => groupIds.has(String(m.group_id)));
for (const m of historicalMembers) if (!accounts.has(m.discord_user_id)) accounts.set(m.discord_user_id, {
  id: m.discord_user_id, name: m.display_name, username: `former-${m.discord_user_id}`, avatar: m.avatar_url,
});
// Catch ledger-only identities too, rather than silently orphaning an old payer or creator.
const refs = new Set();
for (const g of before.groups.filter(g => g.guild_id === guildId)) refs.add(g.created_by);
const expenses = before.expenses.filter(e => groupIds.has(String(e.group_id)));
for (const e of expenses) { refs.add(e.payer_id); refs.add(e.created_by); }
const expenseIds = new Set(expenses.map(e => String(e.id)));
for (const s of before.shares.filter(s => expenseIds.has(String(s.expense_id)))) refs.add(s.discord_user_id);
for (const s of before.settlements.filter(s => groupIds.has(String(s.group_id)))) {
  refs.add(s.from_user_id); refs.add(s.to_user_id); refs.add(s.created_by);
}
for (const id of refs) if (!accounts.has(id)) throw new Error(`Ledger identity ${id} needs a historical profile before import`);
if (!accounts.has(guild.owner_id)) throw new Error('Owner missing');
console.log(`Import plan: ${guild.name}, ${accounts.size} accounts, ${groupIds.size} groups/tabs, ${expenses.length} expenses.`);
if (!process.argv.includes('--apply')) { console.log('Read-only. Pass --apply to import.'); process.exit(0); }
await mkdir('.private', { recursive: true, mode: 0o700 });
await chmod('.private', 0o700);
const backup = `.private/pre-standalone-${new Date().toISOString().replaceAll(':', '-')}.json`;
await writeFile(backup, JSON.stringify({ guild, rawMembers, ledger: before }, null, 2), { mode: 0o600, flag: 'wx' });
const exists = await sql`select to_regclass('public.spaces') as table_name`;
if (exists[0].table_name) {
  const present = await sql`select id from spaces where id = ${guildId}`;
  if (present.length) throw new Error('Already imported. Refusing to overwrite credentials or profiles.');
}
await mkdir('public/avatars', { recursive: true });
for (const a of accounts.values()) {
  if (!a.avatar) continue;
  const res = await fetch(a.avatar);
  if (!res.ok) throw new Error(`Avatar import failed for ${a.username}: ${res.status}`);
  const type = res.headers.get('content-type');
  const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }[type];
  if (!ext) throw new Error('Unexpected avatar content type');
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > 2000000) throw new Error('Oversized avatar');
  a.avatar = `/avatars/${a.id}.${ext}`;
  await writeFile(`public${a.avatar}`, bytes);
}
const token = newToken();
// Save owner access BEFORE committing so interruption never loses the only bootstrap credential.
await writeFile('.private/owner-setup.html', `<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>Hisaab owner setup</title><h1>Set up Hserwer</h1><p>This private link works once and expires in 7 days. After choosing your password, open “Manage member access” to create your friends’ links.</p><a href="https://splitwise-trust.vercel.app/activate#${token}">Set up my Hisaab account</a>`, { mode: 0o600 });
const schema = await readFile(new URL('../db/standalone.sql', import.meta.url), 'utf8');
const statements = schema.split(/;\s*$/m).map(s => s.trim()).filter(Boolean);
await sql.transaction([
  ...statements.map(s => sql(s, [])),
  sql`insert into spaces (id, name, owner_id) values (${guildId}, ${guild.name}, ${guild.owner_id})`,
  ...[...accounts.values()].map(a => sql`insert into accounts (id, space_id, name, username, avatar, invite_hash, invite_expires_at)
    values (${a.id}, ${guildId}, ${a.name}, ${a.username}, ${a.avatar},
      ${a.id === guild.owner_id ? digest(token) : null}, ${a.id === guild.owner_id ? new Date(Date.now() + 7 * 86400000).toISOString() : null})`),
  sql`update group_members m set display_name = a.name, avatar_url = a.avatar from accounts a, groups g
    where m.discord_user_id = a.id and m.group_id = g.id and g.guild_id = ${guildId} and a.space_id = ${guildId}`,
]);
const current = await snapshot();
if (financialDigest(before) !== financialDigest(current)) throw new Error('Ledger changed during migration. Inspect private backup before deployment.');
await writeFile('.private/migration-report.json', JSON.stringify({ guildId, accounts: accounts.size, groups: groupIds.size,
  expenses: expenses.length, settlements: before.settlements.filter(s => groupIds.has(String(s.group_id))).length,
  financialDigest: financialDigest(current), backup }, null, 2), { mode: 0o600 });
console.log('Import complete. Exact ledger and membership fingerprint unchanged. Owner setup saved privately in .private/owner-setup.html.');
