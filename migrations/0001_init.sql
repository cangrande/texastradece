-- TexasTradeCE schema (PRD section 4) plus supporting tables.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  legal_first_name TEXT NOT NULL,
  legal_last_name TEXT NOT NULL,
  tdlr_license_number TEXT NOT NULL,
  tdlr_license_type TEXT NOT NULL,
  license_expiration_date TEXT,
  phone TEXT,
  role TEXT DEFAULT 'student', -- 'student' | 'reviewer' | 'admin'
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_users_license ON users(tdlr_license_number);

CREATE TABLE auth_otps (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL, -- SHA-256 hashed 6-digit OTP
  attempts INTEGER DEFAULT 0, -- max 5 attempts before lock
  expires_at INTEGER NOT NULL, -- 10-minute expiry
  consumed_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_auth_otps_email ON auth_otps(email, created_at);

CREATE TABLE stripe_events (
  event_id TEXT PRIMARY KEY, -- guarantees webhook idempotency
  event_type TEXT NOT NULL,
  processed_at INTEGER NOT NULL
);

CREATE TABLE enrollments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  tdlr_course_number TEXT NOT NULL, -- enforces TDLR no-repeat-course rule
  stripe_session_id TEXT UNIQUE,
  voucher_code_used TEXT,
  status TEXT DEFAULT 'in_progress', -- 'in_progress' | 'completed' | 'reported_to_tdlr'
  total_seconds_completed INTEGER DEFAULT 0,
  current_lesson_id TEXT,
  completed_at INTEGER,
  tdlr_reported_at INTEGER,
  certificate_number TEXT UNIQUE,
  certificate_r2_key TEXT,
  created_at INTEGER NOT NULL,
  last_heartbeat_at INTEGER, -- added: enrollment-wide clock so parallel tabs cannot double-count
  UNIQUE(user_id, tdlr_course_number)
);
CREATE INDEX idx_enrollments_status ON enrollments(status);

CREATE TABLE lesson_progress (
  id TEXT PRIMARY KEY,
  enrollment_id TEXT NOT NULL REFERENCES enrollments(id),
  lesson_id TEXT NOT NULL,
  required_seconds INTEGER NOT NULL,
  accumulated_seconds INTEGER DEFAULT 0,
  quiz_passed INTEGER DEFAULT 0,
  completed_at INTEGER,
  last_heartbeat_at INTEGER,
  UNIQUE(enrollment_id, lesson_id)
);

CREATE TABLE vouchers (
  code TEXT PRIMARY KEY,
  purchaser_email TEXT NOT NULL,
  company_name TEXT,
  stripe_session_id TEXT NOT NULL,
  redeemed_by_user_id TEXT REFERENCES users(id),
  redeemed_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_vouchers_session ON vouchers(stripe_session_id);

CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  enrollment_id TEXT,
  event_type TEXT NOT NULL, -- 'enrolled' | 'heartbeat' | 'lesson_done' | 'cert_issued' | 'tdlr_reported'
  metadata_json TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_audit_enrollment ON audit_logs(enrollment_id);

CREATE TABLE dev_outbox (
  id TEXT PRIMARY KEY,
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body_text TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- Added: curriculum content (seeded from content/, every row labelled as a draft).
CREATE TABLE lessons (
  id TEXT PRIMARY KEY, -- '1.1' ... '3.2'
  position INTEGER NOT NULL UNIQUE,
  title TEXT NOT NULL,
  topic TEXT NOT NULL,
  required_seconds INTEGER NOT NULL,
  body_markdown TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'DRAFT - PENDING SME REVIEW'
);

CREATE TABLE quiz_questions (
  id TEXT PRIMARY KEY,
  lesson_id TEXT NOT NULL REFERENCES lessons(id),
  position INTEGER NOT NULL,
  prompt TEXT NOT NULL,
  options_json TEXT NOT NULL, -- JSON array of 4 strings
  correct_index INTEGER NOT NULL,
  explanation TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'DRAFT - PENDING SME REVIEW',
  UNIQUE(lesson_id, position)
);

-- Added: checkout attempts. Used by mock mode (and kept in Stripe mode for audit).
CREATE TABLE pending_checkouts (
  id TEXT PRIMARY KEY, -- Stripe Checkout Session id (cs_...) or cs_mock_...
  kind TEXT NOT NULL, -- 'single' | 'bulk'
  quantity INTEGER NOT NULL,
  amount_cents INTEGER NOT NULL,
  metadata_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
