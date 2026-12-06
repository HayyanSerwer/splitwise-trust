// Run only with trusted database access. Never prints the generated credential.
import { mkdir, writeFile, chmod } from 'node:fs/promises';
import env from '@next/env';
import { neon } from '@neondatabase/serverless';
import { newToken, digest } from '../lib/password.mjs';
env.loadEnvConfig(process.cwd());
const sql = neon(process.env.DATABASE_URL);
const [owner] = await sql`select a.id from accounts a join spaces s on s.owner_id = a.id
  where s.id = '1424856937224474638' and a.space_id = s.id`;
if (!owner) throw new Error('Imported owner not found');
const token = newToken();
await mkdir('.private', { recursive: true, mode: 0o700 });
await chmod('.private', 0o700);
await writeFile('.private/owner-setup.html', `<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>Hisaab owner setup</title><h1>Set up Hserwer</h1><p>This private link works once and expires in 7 days. Choose a password, then use Manage member access to create your friends’ links.</p><a href="https://splitwise-trust.vercel.app/activate#${token}">Set up my Hisaab account</a>`, { mode: 0o600 });
await sql`update accounts set invite_hash = ${digest(token)}, invite_expires_at = now() + interval '7 days' where id = ${owner.id}`;
console.log('Owner setup link saved privately to .private/owner-setup.html');
