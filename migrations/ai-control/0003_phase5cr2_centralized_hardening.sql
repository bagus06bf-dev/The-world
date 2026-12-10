-- THE WORLD STUDIO — Phase 5C-R2: Centralized Security & Accounting Hardening
-- Mengamankan:
--   - Pemisahan metadata ZDR ketat vs Safety Retention secara objektif pada ai_verified_pricing (CRIT-03 / HIGH-02)
--   - Global lifetime experiment cap, cumulative smoke cap, late settlement atomic tracking,
--     ikatan model/fingerprint rekonsiliasi pada ai_budget_reservations (CRIT-02 / HIGH-04 / LOW-01)

ALTER TABLE ai_verified_pricing ADD COLUMN zdr_catalog_verified INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_verified_pricing ADD COLUMN strict_zdr_supported INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_verified_pricing ADD COLUMN safety_retention_only INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_verified_pricing ADD COLUMN strict_zdr_providers_json TEXT;
ALTER TABLE ai_verified_pricing ADD COLUMN safety_retention_providers_json TEXT;
ALTER TABLE ai_verified_pricing ADD COLUMN is_dynamic_router INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_verified_pricing ADD COLUMN is_free_tier_verified INTEGER NOT NULL DEFAULT 0;

ALTER TABLE ai_budget_reservations ADD COLUMN is_smoke_test INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_budget_reservations ADD COLUMN authorized_models_json TEXT;
ALTER TABLE ai_budget_reservations ADD COLUMN reconciliation_fingerprint TEXT;
ALTER TABLE ai_budget_reservations ADD COLUMN late_settlement_usd REAL NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_ai_res_smoke_status
  ON ai_budget_reservations (is_smoke_test, status);

CREATE INDEX IF NOT EXISTS idx_ai_res_status_created
  ON ai_budget_reservations (status, created_at);
