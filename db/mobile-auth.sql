-- Opaque, single-use, PKCE-bound codes for browser-to-Android login.
-- Discord tokens are encrypted with SESSION_SECRET, never stored in plaintext.
create table if not exists mobile_auth_handoffs (
  code_hash         text primary key,
  challenge         text not null,
  encrypted_session text not null,
  expires_at        timestamptz not null
);

create index if not exists mobile_auth_handoffs_expiry_idx
  on mobile_auth_handoffs (expires_at);
