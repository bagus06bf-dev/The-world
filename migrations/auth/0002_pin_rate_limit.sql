-- THE WORLD STUDIO — Phase 5C-R2: Persistent D1 Rate Limit for Legacy PIN Failures (LOW-01)
CREATE TABLE IF NOT EXISTS pin_rate_limits (
  ip_key TEXT PRIMARY KEY NOT NULL,
  failures INTEGER NOT NULL DEFAULT 0,
  reset_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_pin_rate_reset
  ON pin_rate_limits (reset_at);
