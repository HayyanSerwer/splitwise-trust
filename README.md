# Hisaab

Shared expenses for pepepopo. Next.js/React on Vercel, PostgreSQL on Neon,
and a Java Android WebView app. Hisaab owns its accounts and member roster;
Discord is no longer needed for login, avatars, membership, or balances.

## Accounts and access

Each imported person keeps their original opaque ID, name and username. The
two Raahim accounts remain separate. Historical members remain in the roster
so their ledger history is preserved. Avatars are hosted under `public/avatars`.
The legacy `guild_id` / `discord_user_id` column names remain for compatibility;
they no longer trigger Discord API requests.

Hserwer is the space owner. The owner's private bootstrap file is generated at
`.private/owner-setup.html` (never committed or deployed). It opens a one-use
setup link valid for seven days. Once signed in, **Manage member access** creates
individual setup or password-reset links. Send each link only to its named
recipient. There is no public account claiming or registration.

Members choose a nonempty password with no character-combination rules. Passwords are salted with
scrypt; sessions use random tokens, with hashes stored in the database, and
expire after 90 days. Logout revokes the current session. Redeeming a reset link
increments the account's session version, invalidating all its older sessions.
Database-backed rate limits protect login and setup across server instances.
Old Discord cookies are not accepted: everyone must set up their own password.

Space membership controls the shared overview. Private group routes also check
group membership. Space owners manage account access, not automatic access to
private group ledgers. Monetary amounts remain integer cents and balances are
derived from the original expenses, shares and settlements.

## Runtime and migration

Only `DATABASE_URL` and `SESSION_SECRET` are required at runtime. Run
`npm install`, configure `.env.local`, then `npm run dev`. `npm run build`
creates the production build. Production deploys via the repository's existing
Vercel Git integration.

The pepepopo import has already been applied. Do not rerun it to provision
accounts. `scripts/migrate-standalone.mjs` supports read-only planning by default
and `--apply` for the one-time import. It uses `DISCORD_BOT_TOKEN` only during
import, saves a private snapshot, creates the standalone tables/accounts in a
transaction, copies avatars locally, and compares an exact fingerprint of all
ledger rows and membership IDs before/after. It refuses to overwrite an
already imported space. See `db/standalone.sql` for the additive schema.

For owner password recovery with trusted database access, run
`node scripts/owner-access.mjs`. It creates a new seven-day private link in
`.private/owner-setup.html`; it does not change the password until redeemed.

`npm run migrate` is the older general schema setup command and includes legacy
currency relabelling. Use the targeted import for an existing database.

## Verification

- `npm test`: password hashing tests.
- `HISAAB_TEST_URL=http://127.0.0.1:3035 npm test`: HTTP/database integration tests
  against a running build. Uses temporary fixture accounts/groups and cleans up.
  Covers token replay, expiry, password reset/session revocation, legacy cookie
  rejection, unauthorized access, private-group isolation and rate limits.
- `npm run build`: Next.js build and validation.

## Android

The existing APK loads the live website and supports the new login without an
APK update. A setup link may open in the browser; afterward use the same
username/password in the app. Website updates reach both automatically.

Share `https://splitwise-trust.vercel.app/download` for installation. This page
is intentionally unlisted in navigation. The APK lives in `public/downloads/`.
See [`android/README.md`](android/README.md) for native builds and signing.
