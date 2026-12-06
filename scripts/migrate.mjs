// Applies db/schema.sql. Every statement is `create table if not exists`, so
// running this repeatedly is safe — it is the setup step, not a migration
// history. Reads .env.local so it works the same locally and on Vercel.
import { readFile } from 'node:fs/promises';
import { neon } from '@neondatabase/serverless';

const root = new URL('..', import.meta.url);

try {
  const env = await readFile(new URL('.env.local', root), 'utf8');
  for (const line of env.split('\n')) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].trim().replace(/^["']|["']$/g, '');
    }
  }
} catch {
  // No .env.local — fall back to whatever is already in the environment.
}

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Put it in .env.local first.');
  process.exit(1);
}

const sql = neon(process.env.DATABASE_URL);
const schema = (await Promise.all(['db/schema.sql', 'db/mobile-auth.sql']
  .map((file) => readFile(new URL(file, root), 'utf8')))).join('\n');

// Split on semicolons at end of line; the schema has no functions or strings
// containing one, so this is sufficient and avoids pulling in a SQL parser.
// Leading comment lines are stripped rather than used to skip a chunk — a
// commented statement is still a statement, and dropping it leaves the schema
// half-built.
const statements = schema
  .split(/;\s*$/m)
  .map((s) => s.replace(/^(\s*--[^\n]*\n)+/, '').trim())
  .filter(Boolean);

// The HTTP driver is tagged-template only — it has no .query() — so hand it
// the shape a tagged template would: a strings array carrying .raw, and no
// interpolated values. Safe here because these statements come from a file in
// the repo, never from user input.
const asTemplate = (text) => Object.assign([text], { raw: [text] });

for (const statement of statements) {
  await sql(asTemplate(statement));
  console.log('✓', statement.split('\n')[0].slice(0, 70));
}

// `create table if not exists` leaves an existing table untouched, so a column
// that was renamed in schema.sql has to be renamed on the live table too.
// Guarded by information_schema rather than a DO block, because the statement
// splitter above would cut a $$ body in half at its first semicolon.
const renames = [
  ['expenses', 'amount_paise', 'amount_cents'],
  ['expense_shares', 'amount_paise', 'amount_cents'],
  ['settlements', 'amount_paise', 'amount_cents'],
];

for (const [table, from, to] of renames) {
  const [found] = await sql`
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = ${table} and column_name = ${from}
  `;
  if (found) {
    await sql(asTemplate(`alter table ${table} rename column ${from} to ${to}`));
    console.log(`\u2713 ${table}.${from} -> ${to}`);
  }
}

// Groups created before the switch still say INR; the stored integers are
// minor units either way, so only the label changes.
const relabelled = await sql`
  update groups set currency = 'EUR' where currency <> 'EUR' returning id
`;
if (relabelled.length) console.log(`\u2713 ${relabelled.length} group(s) relabelled to EUR`);

console.log(`\nSchema applied (${statements.length} statements).`);
