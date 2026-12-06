import { readFile } from 'node:fs/promises';
import env from '@next/env';
import { neon } from '@neondatabase/serverless';

env.loadEnvConfig(process.cwd());
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
const sql = neon(process.env.DATABASE_URL);
const schema = await readFile(new URL('../db/mobile-auth.sql', import.meta.url), 'utf8');
for (const statement of schema.split(/;\s*$/m).map((s) => s.trim()).filter(Boolean)) {
  await sql(Object.assign([statement], { raw: [statement] }));
}
console.log('Mobile sign-in schema ready. Existing account and expense tables were not changed.');
