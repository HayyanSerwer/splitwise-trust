-- Additive migration: legacy ledger IDs remain stable opaque identifiers.
create table if not exists spaces (
  id text primary key,
  name text not null,
  owner_id text not null,
  imported_at timestamptz not null default now()
);
create table if not exists accounts (
  id text primary key,
  space_id text not null references spaces(id),
  name text not null,
  username text not null unique,
  avatar text,
  password_hash text,
  session_version integer not null default 0,
  invite_hash text unique,
  invite_expires_at timestamptz,
  claimed_at timestamptz
);
create table if not exists account_sessions (
  token_hash text primary key,
  account_id text not null references accounts(id) on delete cascade,
  session_version integer not null,
  expires_at timestamptz not null
);
create index if not exists account_sessions_expiry on account_sessions(expires_at);
create table if not exists auth_attempts (
  key text primary key,
  count integer not null,
  expires_at timestamptz not null
);
