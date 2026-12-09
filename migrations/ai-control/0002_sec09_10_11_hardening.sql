-- THE WORLD STUDIO — Phase 5A Hardening Round 2 (SEC-09, SEC-10, SEC-11)
-- Memperluas skema AI_CONTROL_DB (D1) untuk:
--   - SEC-09: Lifecycle reservasi (reserved -> dispatched -> pending_reconciliation -> settled/partial_failed/released)
--             beserta metadata rekonsiliasi idempotent & uncertain_usd konservatif
--   - SEC-10: Atomic idempotency claim (status processing/completed/failed/pending_reconciliation + payload fingerprint)
--   - SEC-11: Pemisahan & akumulasi biaya per tahap (actual_usd + estimated_usd + uncertain_usd tanpa double count)

ALTER TABLE ai_budget_reservations ADD COLUMN uncertain_usd REAL NOT NULL DEFAULT 0;
ALTER TABLE ai_budget_reservations ADD COLUMN dispatched_at INTEGER;
ALTER TABLE ai_budget_reservations ADD COLUMN dispatch_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_budget_reservations ADD COLUMN last_stage_index INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_budget_reservations ADD COLUMN stage_ledger_json TEXT;
ALTER TABLE ai_budget_reservations ADD COLUMN reconciliation_key TEXT;
ALTER TABLE ai_budget_reservations ADD COLUMN resolution_note TEXT;
ALTER TABLE ai_budget_reservations ADD COLUMN idempotency_cache_key TEXT;

CREATE INDEX IF NOT EXISTS idx_ai_res_idem_key
  ON ai_budget_reservations (idempotency_cache_key);

ALTER TABLE ai_ledger_entries ADD COLUMN uncertain_usd REAL NOT NULL DEFAULT 0;
ALTER TABLE ai_ledger_entries ADD COLUMN stage_breakdown_json TEXT;

ALTER TABLE ai_idempotency_cache ADD COLUMN actor_key TEXT NOT NULL DEFAULT 'local';
ALTER TABLE ai_idempotency_cache ADD COLUMN payload_fingerprint TEXT NOT NULL DEFAULT '';
ALTER TABLE ai_idempotency_cache ADD COLUMN status TEXT NOT NULL DEFAULT 'completed';
ALTER TABLE ai_idempotency_cache ADD COLUMN http_status INTEGER NOT NULL DEFAULT 200;
ALTER TABLE ai_idempotency_cache ADD COLUMN reservation_id TEXT;
ALTER TABLE ai_idempotency_cache ADD COLUMN claim_token TEXT NOT NULL DEFAULT '';
ALTER TABLE ai_idempotency_cache ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_idempotency_cache ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_ai_idem_status_exp
  ON ai_idempotency_cache (status, expires_at);

CREATE INDEX IF NOT EXISTS idx_ai_idem_res_id
  ON ai_idempotency_cache (reservation_id);
