-- Admin-issued one-time password reset links (no email dependency).
-- Only the SHA-256 hash of the token is stored; the token itself is shown
-- to the issuing admin exactly once. Rows are single-use (used_at) and
-- short-lived (expires_at); issuing a new link invalidates earlier ones
-- for the same user (handled in lib/passwordReset.ts).
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user
  ON password_reset_tokens(user_id, created_at DESC);
