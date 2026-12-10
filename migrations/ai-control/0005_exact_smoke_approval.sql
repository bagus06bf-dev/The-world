-- Keep one-use exact smoke approvals with their reservations beyond cache expiry.
ALTER TABLE ai_budget_reservations ADD COLUMN exact_smoke_approval_hash TEXT;

CREATE UNIQUE INDEX idx_ai_res_exact_smoke_approval
  ON ai_budget_reservations (exact_smoke_approval_hash)
  WHERE exact_smoke_approval_hash IS NOT NULL;
