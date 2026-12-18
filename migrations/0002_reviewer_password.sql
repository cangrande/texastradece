-- Reviewer password login attempts, used for rate limiting and audit.
CREATE TABLE password_login_attempts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  ok INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_password_login_attempts_created ON password_login_attempts (created_at);
