-- THE WORLD STUDIO — Phase 5A Hardening (SEC-01 & SEC-02)
-- Dedicated D1 migration for AI_CONTROL_DB (Cloudflare Free compatible).
-- Stores strongly consistent distributed budget reservations, ledger,
-- global Emergency Stop state, idempotency cache, rate limits, and
-- server-verified model pricing metadata.
-- Separate from AUTH_DB and TW_KV. Local migration only; no production provisioning.

CREATE TABLE IF NOT EXISTS ai_control_state (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS ai_budget_reservations (
  id TEXT PRIMARY KEY,
  actor_key TEXT NOT NULL,
  workflow_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  day_key TEXT NOT NULL,
  month_key TEXT NOT NULL,
  experiment_key TEXT NOT NULL,
  reserved_usd REAL NOT NULL,
  actual_usd REAL,
  estimated_usd REAL,
  status TEXT NOT NULL,
  stages_completed INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  settled_at INTEGER
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_ai_res_status_exp
  ON ai_budget_reservations (status, expires_at);

CREATE INDEX IF NOT EXISTS idx_ai_res_day_status
  ON ai_budget_reservations (day_key, status);

CREATE INDEX IF NOT EXISTS idx_ai_res_month_status
  ON ai_budget_reservations (month_key, status);

CREATE INDEX IF NOT EXISTS idx_ai_res_exp_status
  ON ai_budget_reservations (experiment_key, status);

CREATE TABLE IF NOT EXISTS ai_ledger_entries (
  id TEXT PRIMARY KEY,
  reservation_id TEXT,
  actor_key TEXT NOT NULL,
  chapter_id TEXT NOT NULL,
  workflow_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  model_id TEXT,
  day_key TEXT NOT NULL,
  month_key TEXT NOT NULL,
  experiment_key TEXT NOT NULL,
  status TEXT NOT NULL,
  actual_input_tokens INTEGER NOT NULL DEFAULT 0,
  actual_output_tokens INTEGER NOT NULL DEFAULT 0,
  reasoning_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_input_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_output_tokens INTEGER NOT NULL DEFAULT 0,
  actual_usd REAL,
  estimated_usd REAL,
  cost_source TEXT NOT NULL,
  usage_source TEXT NOT NULL,
  note TEXT,
  created_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_ai_ledger_created
  ON ai_ledger_entries (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_ledger_day
  ON ai_ledger_entries (day_key);

CREATE INDEX IF NOT EXISTS idx_ai_ledger_exp
  ON ai_ledger_entries (experiment_key);

CREATE TABLE IF NOT EXISTS ai_idempotency_cache (
  cache_key TEXT PRIMARY KEY,
  response_json TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_ai_idem_exp
  ON ai_idempotency_cache (expires_at);

CREATE TABLE IF NOT EXISTS ai_rate_limits (
  actor_key TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (actor_key, window_start)
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_ai_rl_exp
  ON ai_rate_limits (expires_at);

CREATE TABLE IF NOT EXISTS ai_verified_pricing (
  provider_id TEXT NOT NULL,
  model_id TEXT NOT NULL,
  input_usd_per_million REAL NOT NULL,
  output_usd_per_million REAL NOT NULL,
  reasoning_usd_per_million REAL,
  context_length INTEGER,
  zdr_supported INTEGER,
  upstream_providers_json TEXT,
  source TEXT NOT NULL,
  verified_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (provider_id, model_id)
) WITHOUT ROWID;
